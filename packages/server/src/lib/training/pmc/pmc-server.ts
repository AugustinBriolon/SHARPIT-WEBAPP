import { prisma } from '@sharpit/db/client';
import { getActivitiesForPmc } from '@sharpit/server/lib/queries';
import { toTrainingDayId, type PmcDayPoint } from '@sharpit/app/lib/training/pmc/pmc';
import {
  aggregateDailyTssPreferringCore,
  computeAthletePmc,
  type CoreSessionTss,
  type PmcPoint,
  toPmcPoints,
} from '@sharpit/app/lib/training/pmc/pmc-history';

/**
 * The athlete's PMC series, computed from the Core's Training Stress.
 *
 * Single entry point for every server-side PMC read, so no surface can end up on a
 * different load source than another. The Core derives TSS through its tiered
 * cascade — power, then heart rate, then pace, then session RPE, then duration —
 * and only falls back to the per-activity estimate for days it does not cover.
 *
 * @see docs/adr/ADR-011-pmc-state-and-window-semantics.md
 */

export interface LoadAthletePmcOptions {
  /** Last day of the series. Defaults to today. */
  refDate?: Date;
  /**
   * Daily entries only: the first instant read. Each day's entry is that day's alone, so a
   * reader that looks back a bounded window loads that window, not two years (ADR-206).
   */
  since?: Date;
}

export async function loadAthletePmcSeries(
  athleteId: string,
  options?: LoadAthletePmcOptions,
): Promise<PmcDayPoint[]> {
  return seriesOf(await loadStressHistory(athleteId, options), options?.refDate);
}

type StressHistory = {
  activities: Awaited<ReturnType<typeof getActivitiesForPmc>>;
  coreSessions: CoreSessionTss[];
};

/** Everything a load reading rests on: the activities and the Core's score of each. */
async function loadStressHistory(
  athleteId: string,
  options?: LoadAthletePmcOptions,
): Promise<StressHistory> {
  // The two are asked for together: the Core's bound only has to reach past the first activity.
  const [activities, coreSessions] = await Promise.all([
    getActivitiesForPmc(athleteId, options?.since),
    loadCoreSessionTss(athleteId, options?.since ?? new Date(0), options?.refDate ?? new Date()),
  ]);
  return { activities, coreSessions };
}

function seriesOf({ activities, coreSessions }: StressHistory, refDate?: Date): PmcDayPoint[] {
  return activities.length === 0 ? [] : computeAthletePmc(activities, { refDate, coreSessions });
}

/** The fitness curve and the daily entries of one athlete from a single read. */
export async function loadAthleteLoad(
  athleteId: string,
  options?: { refDate?: Date },
): Promise<{ points: PmcPoint[]; daily: { load: number; date: Date }[] }> {
  const history = await loadStressHistory(athleteId, options);
  return { points: toPmcPoints(seriesOf(history, options?.refDate)), daily: dailyOf(history) };
}

/** Latest state only — what most callers actually need. */
export async function loadAthletePmcAnchor(
  athleteId: string,
  options?: LoadAthletePmcOptions,
): Promise<PmcDayPoint | null> {
  const series = await loadAthletePmcSeries(athleteId, options);
  return series.at(-1) ?? null;
}

/** Chart-ready points across the whole history; slice for display. */
export async function loadAthletePmcPoints(
  athleteId: string,
  options?: LoadAthletePmcOptions,
): Promise<PmcPoint[]> {
  return toPmcPoints(await loadAthletePmcSeries(athleteId, options));
}

/**
 * One entry per training day, carrying the Core's Training Stress.
 *
 * Feeds `computeTrainingLoad` (ACWR, rolling weekly load, monotony) from the same
 * source as the PMC. Both used to read `Activity.load` independently, which meant
 * the ACWR gauge and the fitness chart could disagree about the same week.
 */
export async function loadDailyTrainingStressEntries(
  athleteId: string,
  options?: LoadAthletePmcOptions,
): Promise<{ load: number; date: Date }[]> {
  return dailyOf(await loadStressHistory(athleteId, options));
}

function dailyOf({ activities, coreSessions }: StressHistory): { load: number; date: Date }[] {
  if (activities.length === 0) {
    return [];
  }
  const dailyTss = aggregateDailyTssPreferringCore(activities, coreSessions);

  return [...dailyTss.entries()].map(([trainingDayId, load]) => ({
    load,
    // Midday avoids a timezone shift when the consumer re-derives the training day.
    date: new Date(`${trainingDayId}T12:00:00.000Z`),
  }));
}

/**
 * Each session's load as the Core scored it, its latest version, for sessions that still exist.
 * The database reads the one figure out of the payload: every page asks for this over the whole
 * history, and the full payloads weighed thirty times more (ADR-230).
 */
async function loadCoreSessionTss(
  athleteId: string,
  from: Date,
  to: Date,
): Promise<CoreSessionTss[]> {
  const rows = await prisma.$queryRaw<{ trainingDayId: string | null; tssScore: number | null }[]>`
    SELECT DISTINCT ON (f."sessionObsId")
      f."trainingDayId", (f."data"->>'tssScore')::float8 AS "tssScore"
    FROM "FeatureSet" f
    JOIN "Observation" o ON o."id" = f."sessionObsId" AND o."athleteId" = f."athleteId"
    WHERE f."athleteId" = ${athleteId}
      AND f."category" = 'SESSION'
      AND f."status" = 'COMPUTED'
      AND f."trainingDayId" BETWEEN ${toTrainingDayId(from)} AND ${toTrainingDayId(to)}
    ORDER BY f."sessionObsId", f."version" DESC`;
  // A null score means extraction could not produce one; that day falls back to
  // the per-activity estimate rather than counting the session as zero load.
  return rows.flatMap(({ trainingDayId, tssScore }) =>
    trainingDayId !== null && tssScore !== null && Number.isFinite(tssScore)
      ? [{ trainingDayId, tssScore }]
      : [],
  );
}
