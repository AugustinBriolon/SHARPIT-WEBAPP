import { addDays, format } from 'date-fns';
import { prisma } from '@sharpit/db/client';
import { computeTrainingDayId } from '@sharpit/core/training/training-day';
import type { PlannedSessionWeatherSignals } from '@sharpit/core/planned-session/types';
import { athleteTimeZone, localDayAndMinute } from '@sharpit/server/lib/athlete-time-zone';
import { resolveHomeLocation } from '@sharpit/server/lib/geocoding/home-location';
import { SHORT_NIGHT_MIN } from '@sharpit/server/lib/morning-recalibration/body-signals';
import { fetchForecastPredictions } from '@sharpit/server/lib/planned-session/forecast/forecast-fetch';
import { redis } from '@sharpit/server/lib/redis';
import { getHealthEntries } from '@sharpit/server/lib/queries';
import { extractSessionWeatherSignals } from '@sharpit/server/lib/planned-session/forecast/weather-signals';

/** What the days themselves say of a week (ADR-240): the usual hour, the nights, the sky. */

/** Past starts, in minutes after midnight, by sport; `all` for a sport that has too few. */
type Starts = Readonly<Record<string, readonly number[]>>;
export type UsualStarts = { weekday: Starts; weekend: Starts };

/** The athlete's clock as the week is written: no session starts before it. */
export type Clock = { dayId: string; minute: number };

/** How rough a day is for an outing outdoors, 0 to 1. */
export type RoughDay = { date: string; run: number; bike: number };

const median = (values: readonly number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

/** Outings of a sport before its own hours speak for it. */
const HABIT_FROM = 4;

/** An activity's date is the clock on the wall, written as UTC. A start at midnight has no hour. */
export function usualStarts(logged: readonly { type: string; date: Date }[]): UsualStarts {
  const of = (isWeekend: boolean): Starts => {
    const all: number[] = [];
    const bySport: Record<string, number[]> = {};
    for (const { type, date } of logged) {
      const minute = date.getUTCHours() * 60 + date.getUTCMinutes();
      if (minute > 0 && (date.getUTCDay() % 6 === 0) === isWeekend) {
        all.push(minute);
        bySport[type] = [...(bySport[type] ?? []), minute];
      }
    }
    return { ...bySport, all };
  };
  return { weekday: of(false), weekend: of(true) };
}

/** The starts that speak for a sport: its own, else every outing's, else none. */
export function startsFor(starts: Starts, sport: string): readonly number[] {
  const own = starts[sport] ?? [];
  const all = starts.all ?? [];
  if (own.length >= HABIT_FROM) {
    return own;
  }
  return all.length >= HABIT_FROM ? all : [];
}

/** The hour it is for the athlete; null when unknown, and today is then a whole day. */
export async function readClock(athleteId: string, now: Date): Promise<Clock | null> {
  try {
    return localDayAndMinute(now, await athleteTimeZone(athleteId));
  } catch {
    return null;
  }
}

/** Nights known in the last week before they say something. */
const NIGHTS_FROM = 4;

/** Half the week's nights or more under six hours: sleep is owed, one bad night is not. */
export function isShortOfSleep(nights: readonly (number | null)[]): boolean {
  const known = nights.filter((minutes): minutes is number => minutes !== null && minutes > 0);
  return known.length >= NIGHTS_FROM && median(known) < SHORT_NIGHT_MIN;
}

/** The nights of the last week weigh on a week that starts within these days. */
const NIGHTS_READ = 7;
const SLEEP_COUNTS_DAYS = 3;

/** Whether sleep is owed as the week starts; a reading that fails says nothing. */
export async function readShortOfSleep(athleteId: string, start: Date): Promise<boolean> {
  const now = new Date();
  if (start > addDays(now, SLEEP_COUNTS_DAYS)) {
    return false;
  }
  try {
    const nights = await getHealthEntries(athleteId, NIGHTS_READ, now);
    return isShortOfSleep(nights.map((night) => night.sleepMinutes));
  } catch {
    return false;
  }
}

/** From where the sky starts to weigh to where nobody goes out. */
const share = (value: number | null | undefined, from: number, to: number) =>
  value === null || value === undefined
    ? 0
    : Math.min(1, Math.max(0, (value - from) / (to - from)));

export function roughnessOf(sky: PlannedSessionWeatherSignals): { run: number; bike: number } {
  const heat = share(sky.maxTemperatureC, 28, 36);
  const rain = share(sky.totalPrecipitationMm, 5, 20);
  const cold = (from: number, to: number) => share(-(sky.minTemperatureC ?? 99), from, to);
  return {
    run: Math.max(heat, rain * 0.6, share(sky.maxWindMps, 14, 22), cold(5, 15)),
    // Wet or frozen roads and wind weigh more on two wheels.
    bike: Math.max(heat, rain, share(sky.maxWindMps, 9, 16), cold(-1, 4)),
  };
}

/** A forecast is read this far ahead; past it, it says little. */
const FORECAST_DAYS = 9;
/** The week does not wait for the sky longer than this. */
const FORECAST_WAIT_MS = 2500;
/** The sky read for a place serves every week written there for three hours. */
const FORECAST_KEPT_S = 3 * 60 * 60;
const DAYLIGHT = { from: 7, to: 20 };

/** The rough days of the week, from the forecast where the athlete lives; none when unknown. */
export async function readRoughDays(
  athleteId: string,
  start: Date,
  days: number,
): Promise<RoughDay[]> {
  const now = new Date();
  const from = start > now ? start : now;
  const last = addDays(now, FORECAST_DAYS);
  const end = addDays(start, days) < last ? addDays(start, days) : last;
  if (from >= end) {
    return [];
  }
  const late = new Promise<RoughDay[]>((resolve) => {
    setTimeout(() => {
      console.warn('[coach/plan] forecast too late: the week is written without the sky');
      resolve([]);
    }, FORECAST_WAIT_MS).unref();
  });
  return Promise.race([forecastDays(athleteId, from, end).catch(() => []), late]);
}

/**
 * Read at home: a day away is left out of the engine's reading, and the week is mostly lived there.
 * The place is kept to a tenth of a degree, a city's sky, and says nothing of whose it is.
 */
async function forecastDays(athleteId: string, from: Date, end: Date): Promise<RoughDay[]> {
  const { source, latitude, longitude } = await resolveHomeLocation(prisma, athleteId);
  if (source === 'default') {
    return [];
  }
  const place = { latitude: Number(latitude.toFixed(1)), longitude: Number(longitude.toFixed(1)) };
  const span = `${format(from, 'yyyy-MM-dd')}:${format(end, 'yyyy-MM-dd')}`;
  const key = `sharpit:sky:${place.latitude}:${place.longitude}:${span}`;
  const kept = await redis?.get<RoughDay[]>(key).catch(() => null);
  if (kept) {
    return kept;
  }
  const { predictions } = await fetchForecastPredictions({
    location: place,
    windowStart: from,
    windowEnd: end,
    athleteId,
    trainingDayId: computeTrainingDayId(from),
  });
  const days = roughDaysOf(predictions);
  if (days.length > 0) {
    // Kept even when it comes too late for this week: the next one finds it.
    await redis?.set(key, days, { ex: FORECAST_KEPT_S }).catch(() => null);
  }
  return days;
}

type Predictions = Awaited<ReturnType<typeof fetchForecastPredictions>>['predictions'];

function roughDaysOf(predictions: Predictions): RoughDay[] {
  const byDay = new Map<string, Predictions>();
  for (const prediction of predictions) {
    const hour = prediction.targetAt.getHours();
    if (hour >= DAYLIGHT.from && hour <= DAYLIGHT.to) {
      const date = format(prediction.targetAt, 'yyyy-MM-dd');
      byDay.set(date, [...(byDay.get(date) ?? []), prediction]);
    }
  }
  return [...byDay].map(([date, hours]) => ({
    date,
    ...roughnessOf(extractSessionWeatherSignals(hours)),
  }));
}
