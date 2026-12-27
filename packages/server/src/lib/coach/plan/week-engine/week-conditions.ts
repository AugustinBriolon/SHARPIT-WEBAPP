import { addDays, format } from 'date-fns';
import { prisma } from '@sharpit/db/client';
import { computeTrainingDayId } from '@sharpit/core/training/training-day';
import type { PlannedSessionWeatherSignals } from '@sharpit/core/planned-session/types';
import { resolveAthleteGeoLocation } from '@sharpit/server/lib/environment/athlete-location';
import { SHORT_NIGHT_MIN } from '@sharpit/server/lib/morning-recalibration/body-signals';
import { fetchForecastPredictions } from '@sharpit/server/lib/planned-session/forecast/forecast-fetch';
import { getHealthEntries } from '@sharpit/server/lib/queries';
import { extractSessionWeatherSignals } from '@sharpit/server/lib/planned-session/forecast/weather-signals';

/** What the days themselves say of a week (ADR-240): the usual hour, the nights, the sky. */

/** Minutes after midnight the athlete usually starts at; null when nothing usual stands out. */
export type UsualStart = { weekday: number | null; weekend: number | null };

/** How rough a day is for an outing outdoors, 0 to 1. */
export type RoughDay = { date: string; run: number; bike: number };

const median = (values: readonly number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

/** Outings before an hour is a habit, and how far from it most of them may be. */
const HABIT_FROM = 5;
const HABIT_SPREAD = 90;

function usualOf(starts: readonly number[]): number | null {
  if (starts.length < HABIT_FROM) {
    return null;
  }
  const middle = median(starts);
  const near = starts.filter((start) => Math.abs(start - middle) <= HABIT_SPREAD).length;
  return near >= starts.length / 2 ? middle : null;
}

/** An activity's date is the clock on the wall, written as UTC. A start at midnight has no hour. */
export function usualStart(dates: readonly Date[]): UsualStart {
  const timed = dates
    .map((date) => ({
      minutes: date.getUTCHours() * 60 + date.getUTCMinutes(),
      isWeekend: date.getUTCDay() % 6 === 0,
    }))
    .filter(({ minutes }) => minutes > 0);
  const of = (isWeekend: boolean) =>
    usualOf(timed.filter((start) => start.isWeekend === isWeekend).map(({ minutes }) => minutes));
  return { weekday: of(false), weekend: of(true) };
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
const FORECAST_WAIT_MS = 1200;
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
    setTimeout(() => resolve([]), FORECAST_WAIT_MS).unref();
  });
  return Promise.race([forecastDays(athleteId, from, end).catch(() => []), late]);
}

async function forecastDays(athleteId: string, from: Date, end: Date): Promise<RoughDay[]> {
  const trainingDayId = computeTrainingDayId(from);
  const { source, ...location } = await resolveAthleteGeoLocation(prisma, athleteId, trainingDayId);
  if (source === 'default') {
    return [];
  }
  const { predictions } = await fetchForecastPredictions({
    location,
    windowStart: from,
    windowEnd: end,
    athleteId,
    trainingDayId,
  });
  const byDay = new Map<string, typeof predictions>();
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
