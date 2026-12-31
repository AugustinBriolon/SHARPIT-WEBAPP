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

export async function loadSleepReading(athleteId: string, dayId: string): Promise<SleepReading> {
  const day = new Date(`${dayId}T00:00:00.000Z`);
  const since = addDays(day, -SLEEP_READING_DAYS);
  const evening = addDays(day, -1);
  const [health, profile, activities, journals, excludedDayIds, hearts] = await Promise.all([
    getHealthEntries(athleteId, SLEEP_READING_DAYS + 1, parseISO(dayId)),
    prisma.athleteProfile.findUnique({
      where: { id: athleteId },
      select: { sleepTargetMinutes: true },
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
      where: { athleteId, date: { in: [evening, day] } },
      select: { date: true, bpm: true },
    }),
  ]);
  const slots = (date: Date) =>
    hearts.find((row) => row.date.getTime() === date.getTime())?.bpm ?? [];
  return readSleep({
    dayId,
    targetMin: profile?.sleepTargetMinutes ?? SLEEP_TARGET_MIN,
    nights: new Map(health.map((row) => [healthDayKey(row.date), row])),
    sessions: sessionsByDay(activities),
    mobility: mobilityByDay(journals),
    excludedDayIds,
    heart: { evening: slots(evening), morning: slots(day) },
  });
}
