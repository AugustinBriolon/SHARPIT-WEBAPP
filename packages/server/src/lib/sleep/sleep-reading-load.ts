import { addDays, parseISO } from 'date-fns';
import { prisma } from '@sharpit/db/client';
import { healthDayKey } from '@sharpit/app/lib/health/health';
import type { RecordedFactor } from '@sharpit/app/lib/journal/journal-habit-analysis';
import { visibleActivityWhere } from '@sharpit/app/lib/query/activity-include';
import {
  readSleep,
  SLEEP_READING_DAYS,
  type SleepReading,
  type SleepReadingSession,
} from '@sharpit/app/lib/sleep/sleep-reading';
import { SLEEP_TARGET_MIN } from '@sharpit/core/sleep/targets';
import {
  loadExcludedDayIds,
  parseRecordedFactors,
  trainingDayIdFromDate,
} from '@sharpit/server/lib/journal/journal-habit-analysis-load';
import { readPastNight, SLEEP_NIGHT_DAYS } from '@sharpit/server/lib/presentation/sleep/sleep';
import { projectV1Sleep, type V1SleepResponse } from '@sharpit/server/lib/presentation/v1/sleep';
import { getHealthEntries } from '@sharpit/server/lib/queries';

type ActivityRow = { type: string; date: Date; duration: number | null };

/** `Activity.date` is the athlete's own clock written as UTC (ADR-059). */
function sessionsByDay(rows: readonly ActivityRow[]): Map<string, SleepReadingSession[]> {
  const byDay = new Map<string, SleepReadingSession[]>();
  for (const { type, date, duration } of rows) {
    const day = trainingDayIdFromDate(date);
    const session = {
      sport: type,
      minutes: (duration ?? 0) / 60,
      startMinute: date.getUTCHours() * 60 + date.getUTCMinutes(),
    };
    byDay.set(day, [...(byDay.get(day) ?? []), session]);
  }
  return byDay;
}

function mobilityByDay(
  rows: ReadonlyArray<{ trainingDayId: string; factors: unknown }>,
): Map<string, RecordedFactor> {
  const byDay = new Map<string, RecordedFactor>();
  for (const row of rows) {
    const { mobility } = parseRecordedFactors(row.factors);
    if (mobility) {
      byDay.set(row.trainingDayId, mobility);
    }
  }
  return byDay;
}

/** `count` days ending on `dayId`, oldest first. */
function daysEndingOn(dayId: string, count: number): string[] {
  const last = new Date(`${dayId}T00:00:00.000Z`);
  return Array.from({ length: count }, (_, index) =>
    trainingDayIdFromDate(addDays(last, index + 1 - count)),
  );
}

/** One read of the database, whatever the number of nights read from it. */
async function loadSleepMonths(athleteId: string, dayId: string, count: number) {
  const day = new Date(`${dayId}T00:00:00.000Z`);
  const since = addDays(day, 1 - count - SLEEP_READING_DAYS);
  const [health, profile, activities, journals, excludedDayIds, hearts] = await Promise.all([
    getHealthEntries(athleteId, SLEEP_READING_DAYS + count, parseISO(dayId)),
    prisma.athleteProfile.findUnique({
      where: { id: athleteId },
      select: { sleepTargetMinutes: true, sleepBedtimeTargetMin: true },
    }),
    prisma.activity.findMany({
      where: { athleteId, ...visibleActivityWhere, date: { gte: since, lt: addDays(day, 1) } },
      select: { type: true, date: true, duration: true },
    }),
    prisma.athleteDayJournal.findMany({
      where: { athleteId, trainingDayId: { gte: trainingDayIdFromDate(since), lte: dayId } },
      select: { trainingDayId: true, factors: true },
    }),
    loadExcludedDayIds(prisma, athleteId),
    prisma.dayHeart.findMany({
      where: { athleteId, date: { gte: addDays(day, -count), lte: day } },
      select: { date: true, bpm: true },
    }),
  ]);
  const shared = {
    targetMin: profile?.sleepTargetMinutes ?? SLEEP_TARGET_MIN,
    nights: new Map(health.map((row) => [healthDayKey(row.date), row])),
    sessions: sessionsByDay(activities),
    mobility: mobilityByDay(journals),
    excludedDayIds,
  };
  const slots = new Map(hearts.map((row) => [trainingDayIdFromDate(row.date), row.bpm]));
  const read = (night: string): SleepReading => {
    const [evening, morning] = daysEndingOn(night, 2).map((id) => slots.get(id) ?? []);
    return readSleep({ ...shared, dayId: night, heart: { evening: evening!, morning: morning! } });
  };
  return { health, profile, read };
}

export async function loadSleepReading(athleteId: string, dayId: string): Promise<SleepReading> {
  return (await loadSleepMonths(athleteId, dayId, 1)).read(dayId);
}

/** What the phone keeps to turn from a night to the next without asking (ADR-255). */
export const SLEEP_NIGHTS_COUNT = 31;

/** A month of nights ending on `until`, each as `/api/v1/sleep` gives it, oldest first. */
export async function loadSleepNights(
  athleteId: string,
  until: string,
): Promise<V1SleepResponse[]> {
  const { health, profile, read } = await loadSleepMonths(athleteId, until, SLEEP_NIGHTS_COUNT);
  return daysEndingOn(until, SLEEP_NIGHTS_COUNT).map((day) => {
    const last = parseISO(day);
    const first = addDays(last, 1 - SLEEP_NIGHT_DAYS);
    const around = health.filter((row) => {
      const key = healthDayKey(row.date);
      return key <= day && key >= healthDayKey(first);
    });
    return projectV1Sleep(readPastNight(day, around, profile), day, null, read(day));
  });
}
