/**
 * Load joined journal × DailyHealth series, the daily training load and the days set aside
 * (trips, declared illness), for habit analysis.
 */

import type { Prisma, PrismaClient } from '@prisma/client';
import { parseDayJournalEntry } from '@sharpit/app/lib/journal/day-journal';
import {
  LATE_COFFEE_FACTOR_ID,
  lateCoffeeFactor,
} from '@sharpit/app/lib/journal/journal-caffeine-timing';
import {
  buildJournalHabitFindings,
  recordedFactorValue,
  shiftTrainingDayId,
  type JournalAnalysisDay,
  type JournalHabitFinding,
  type RecordedFactor,
} from '@sharpit/app/lib/journal/journal-habit-analysis';
import { dayHasJournalSignal } from '@sharpit/app/lib/journal/journal-limits';
import {
  buildJournalHabitOverview,
  type JournalHabitOverview,
} from '@sharpit/app/lib/journal/journal-habit-overview';
import { toUtcDateOnly } from '@sharpit/app/lib/travel-context/calendar-date';
import { getDayScores } from '@sharpit/server/infrastructure/athlete-state/snapshot-repository';
import { loadDailyTrainingStressEntries } from '@sharpit/server/lib/training/pmc/pmc-server';

export function trainingDayIdFromDate(date: Date): string {
  return toUtcDateOnly(date).toISOString().slice(0, 10);
}

/** Recorded yes/no states from a journal `factors` JSON bag; unset is dropped. */
export function parseRecordedFactors(raw: unknown): Record<string, RecordedFactor | null> {
  if (!raw || typeof raw !== 'object') {
    return {};
  }
  const factors: Record<string, RecordedFactor | null> = {};
  for (const [id, state] of Object.entries(raw as Record<string, unknown>)) {
    const recorded = recordedFactorValue(typeof state === 'string' ? state : null);
    if (recorded !== null) {
      factors[id] = recorded;
    }
  }
  return factors;
}

const JOURNAL_ROW_SELECT = {
  trainingDayId: true,
  factors: true,
  moodLabel: true,
  hydrationMl: true,
  caffeineMg: true,
  caffeineMinute: true,
  drivingMinutes: true,
  updatedAt: true,
} as const;

export const HEALTH_ROW_SELECT = {
  date: true,
  sleepMinutes: true,
  sleepBedtimeMin: true,
  recoveryScore: true,
  bodyBattery: true,
} as const;

type JournalRow = Prisma.AthleteDayJournalGetPayload<{ select: typeof JOURNAL_ROW_SELECT }>;
type HealthRow = Prisma.DailyHealthGetPayload<{ select: typeof HEALTH_ROW_SELECT }>;

function indexHealthByDay(rows: readonly HealthRow[]): Map<string, HealthRow> {
  const healthByDay = new Map<string, HealthRow>();
  for (const row of rows) {
    healthByDay.set(trainingDayIdFromDate(row.date), row);
  }
  return healthByDay;
}

/**
 * SharpIt's own recovery by morning, null for an athlete it never read (ADR-260). Garmin stopped
 * sending its Training Readiness for some: read alone, it left out every morning since. The two
 * are never mixed, they are not on one scale.
 */
export async function loadOwnRecovery(
  athleteId: string,
  since: string | null,
): Promise<ReadonlyMap<string, number> | null> {
  const own = new Map<string, number>();
  for (const { date, readiness } of await getDayScores(athleteId, since)) {
    if (readiness !== null) {
      own.set(date, readiness);
    }
  }
  return own.size > 0 ? own : null;
}

function healthOutcomes(
  dayId: string,
  health: HealthRow | undefined,
  own: ReadonlyMap<string, number> | null,
): Pick<JournalAnalysisDay, 'sleepMinutes' | 'recoveryScore' | 'bodyBattery'> {
  return {
    sleepMinutes: health?.sleepMinutes ?? null,
    recoveryScore: (own ? own.get(dayId) : health?.recoveryScore) ?? null,
    bodyBattery: health?.bodyBattery ?? null,
  };
}

/**
 * The day's caffeine timing as a factor (ADR-139): its last coffee against the bedtime of the night
 * after it, the one the analysis reads the day's habits on.
 */
function caffeineTimingFactors(
  row: JournalRow,
  healthByDay: Map<string, HealthRow>,
): Record<string, RecordedFactor> {
  const nextDay = shiftTrainingDayId(row.trainingDayId, 1);
  const late = lateCoffeeFactor({
    caffeineMg: row.caffeineMg,
    lastCoffeeMinute: row.caffeineMinute,
    nextBedtimeMinute: nextDay ? (healthByDay.get(nextDay)?.sleepBedtimeMin ?? null) : null,
  });
  return late ? { [LATE_COFFEE_FACTOR_ID]: late } : {};
}

/** Null when the day carries no explicit athlete signal. */
function toAnalysisDay(
  row: JournalRow,
  healthByDay: Map<string, HealthRow>,
  own: ReadonlyMap<string, number> | null,
): JournalAnalysisDay | null {
  const entry = parseDayJournalEntry(row.trainingDayId, {
    trainingDayId: row.trainingDayId,
    factors: row.factors,
    moodLabel: row.moodLabel,
    hydrationMl: row.hydrationMl,
    caffeineMg: row.caffeineMg,
    drivingMinutes: row.drivingMinutes,
    updatedAt: row.updatedAt.toISOString(),
  });
  if (!entry || !dayHasJournalSignal(entry)) {
    return null;
  }
  return {
    trainingDayId: row.trainingDayId,
    factors: {
      ...parseRecordedFactors(entry.factors),
      ...caffeineTimingFactors(row, healthByDay),
    },
    ...healthOutcomes(row.trainingDayId, healthByDay.get(row.trainingDayId), own),
  };
}

/**
 * The mornings nothing was noted on, between the first day noted and the one after the last: a
 * habit of the evening before is read on them too, and they are part of the form around a morning.
 */
function withEveryMorning(
  noted: readonly JournalAnalysisDay[],
  healthByDay: Map<string, HealthRow>,
  own: ReadonlyMap<string, number> | null,
): JournalAnalysisDay[] {
  const first = noted[0]?.trainingDayId;
  const last = shiftTrainingDayId(noted[noted.length - 1]?.trainingDayId ?? '', 1);
  if (!first || !last) {
    return [];
  }
  const known = new Set(noted.map((day) => day.trainingDayId));
  const silent = [...new Set([...healthByDay.keys(), ...(own?.keys() ?? [])])]
    .filter((dayId) => dayId > first && dayId <= last && !known.has(dayId))
    .map((trainingDayId) => ({
      trainingDayId,
      factors: {},
      ...healthOutcomes(trainingDayId, healthByDay.get(trainingDayId), own),
    }));
  return [...noted, ...silent].sort((a, b) => a.trainingDayId.localeCompare(b.trainingDayId));
}

/** `noted`: the days that carry a signal; `mornings`: those and the silent ones between them. */
export async function loadJournalAnalysisSeries(
  prisma: PrismaClient,
  athleteId: string,
): Promise<{ noted: JournalAnalysisDay[]; mornings: JournalAnalysisDay[] }> {
  const [journals, healthRows, own] = await Promise.all([
    prisma.athleteDayJournal.findMany({ where: { athleteId }, select: JOURNAL_ROW_SELECT }),
    prisma.dailyHealth.findMany({ where: { athleteId }, select: HEALTH_ROW_SELECT }),
    loadOwnRecovery(athleteId, null),
  ]);

  const healthByDay = indexHealthByDay(healthRows);
  const days: JournalAnalysisDay[] = [];
  for (const row of journals) {
    const day = toAnalysisDay(row, healthByDay, own);
    if (day) {
      days.push(day);
    }
  }

  const noted = days.sort((a, b) => a.trainingDayId.localeCompare(b.trainingDayId));
  return { noted, mornings: withEveryMorning(noted, healthByDay, own) };
}

const DAY_MS = 86_400_000;

/** Calendar days from the first to the last signalled day, inclusive. */
export function countDaysInSpan(series: readonly JournalAnalysisDay[]): number {
  const first = series[0]?.trainingDayId;
  const last = series[series.length - 1]?.trainingDayId;
  if (!first || !last) {
    return 0;
  }
  return Math.round((Date.parse(last) - Date.parse(first)) / DAY_MS) + 1;
}

/** TSS per training day, from the same source as the PMC (the Core's Training Stress). */
export async function loadDailyLoadByDay(athleteId: string): Promise<Map<string, number>> {
  const entries = await loadDailyTrainingStressEntries(athleteId);
  return new Map(entries.map(({ date, load }) => [trainingDayIdFromDate(date), load]));
}

/** A period longer than this is not a parenthesis in the athlete's life: it is their life. */
const MAX_EXCLUDED_PERIOD_DAYS = 120;

/** Every training day from `start` to `end` inclusive, for each period. */
export function dayIdsInPeriods(periods: ReadonlyArray<{ start: Date; end: Date }>): Set<string> {
  const ids = new Set<string>();
  for (const { start, end } of periods) {
    const first = toUtcDateOnly(start).getTime();
    const last = toUtcDateOnly(end).getTime();
    const length = Math.round((last - first) / DAY_MS) + 1;
    if (length < 1 || length > MAX_EXCLUDED_PERIOD_DAYS) {
      continue;
    }
    for (let offset = 0; offset < length; offset += 1) {
      ids.add(new Date(first + offset * DAY_MS).toISOString().slice(0, 10));
    }
  }
  return ids;
}

/**
 * The days the analysis does not compare (ADR-140): the athlete's trips, where the bed, the
 * clock and the habits all change at once, and the periods they declared themselves sick.
 */
export async function loadExcludedDayIds(
  prisma: PrismaClient,
  athleteId: string,
  now: Date = new Date(),
): Promise<Set<string>> {
  const [trips, sickPeriods] = await Promise.all([
    prisma.athleteTravelContext.findMany({
      where: { athleteId, type: 'TRAVEL' },
      select: { startDate: true, endDate: true },
    }),
    prisma.athleteActivityStatusHistory.findMany({
      where: { athleteId, status: 'sick' },
      select: { startedAt: true, endedAt: true },
    }),
  ]);
  return dayIdsInPeriods([
    ...trips.map((trip) => ({ start: trip.startDate, end: trip.endDate })),
    ...sickPeriods.map((period) => ({ start: period.startedAt, end: period.endedAt ?? now })),
  ]);
}

export type JournalHabitFindings = {
  daysWithSignal: number;
  daysInSpan: number;
  findings: JournalHabitFinding[];
};

async function loadJournalHabitInputs(prisma: PrismaClient, athleteId: string) {
  const [{ noted, mornings }, loadByDay, excludedDayIds] = await Promise.all([
    loadJournalAnalysisSeries(prisma, athleteId),
    loadDailyLoadByDay(athleteId),
    loadExcludedDayIds(prisma, athleteId),
  ]);
  return { noted, mornings, options: { loadByDay, excludedDayIds } };
}

function readFindings({
  noted,
  mornings,
  options,
}: Awaited<ReturnType<typeof loadJournalHabitInputs>>): JournalHabitFindings {
  return {
    daysWithSignal: noted.length,
    daysInSpan: countDaysInSpan(noted),
    findings: buildJournalHabitFindings(mornings, options),
  };
}

export async function loadJournalHabitFindings(
  prisma: PrismaClient,
  athleteId: string,
): Promise<JournalHabitFindings> {
  return readFindings(await loadJournalHabitInputs(prisma, athleteId));
}

/** The findings, and every habit compared whether or not something came of it. */
export async function loadJournalHabitReading(
  prisma: PrismaClient,
  athleteId: string,
): Promise<JournalHabitFindings & { overview: JournalHabitOverview }> {
  const inputs = await loadJournalHabitInputs(prisma, athleteId);
  const read = readFindings(inputs);
  return {
    ...read,
    overview: buildJournalHabitOverview(inputs.mornings, inputs.options, read.findings),
  };
}
