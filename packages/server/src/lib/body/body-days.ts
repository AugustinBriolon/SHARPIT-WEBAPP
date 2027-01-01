import { addDays } from 'date-fns';
import type { AthleteSnapshot } from '@sharpit/app/athlete-state/snapshot';
import { dayMeasures, type DayMeasure } from '@sharpit/app/lib/body/day-measures';
import { healthDayKey } from '@sharpit/app/lib/health/health';
import { visibleActivityWhere } from '@sharpit/app/lib/query/activity-include';
import { SLEEP_READING_DAYS } from '@sharpit/app/lib/sleep/sleep-reading';
import { prisma } from '@sharpit/db/client';
import { getAthleteSnapshotsInSpan } from '@sharpit/server/infrastructure/athlete-state/snapshot-repository';
import type { DayCurves } from '@sharpit/server/lib/body/day-heart';
import { batteryOfDay } from '@sharpit/server/lib/engines/day-battery-engine';
import { trainingDayIdFromDate } from '@sharpit/server/lib/journal/journal-habit-analysis-load';
import { readEffort } from '@sharpit/server/lib/presentation/effort/effort';
import { readRecovery } from '@sharpit/server/lib/presentation/recovery/recovery';
import { targetBandOfDay } from '@sharpit/server/lib/presentation/v1/day-scores';
import { projectV1Effort, type V1EffortResponse } from '@sharpit/server/lib/presentation/v1/effort';
import {
  projectV1Recovery,
  type V1RecoveryResponse,
} from '@sharpit/server/lib/presentation/v1/recovery';
import { getHealthEntries } from '@sharpit/server/lib/queries';
import { loadAthleteLoad } from '@sharpit/server/lib/training/pmc/pmc-server';

export const BODY_DAYS_COUNT = 31;

export type V1BodyDaySession = {
  id: string;
  sport: string;
  title: string | null;
  /** Minutes after midnight, on the athlete's clock. */
  startMin: number;
  minutes: number;
};

export type V1BodyDay = {
  trainingDayId: string;
  /** As their own routes give them; null for a day never read. */
  recovery: V1RecoveryResponse | null;
  effort: V1EffortResponse | null;
  heart: DayCurves;
  measures: DayMeasure[];
  sessions: V1BodyDaySession[];
};

type Heart = { date: Date; bpm: number[]; battery: number[] };
const read = (slots: number[]) => slots.map((value) => (value > 0 ? value : null));

/** One read of the database, whatever the number of days read from it. */
async function loadRows(athleteId: string, until: string) {
  const last = new Date(`${until}T00:00:00.000Z`);
  const first = addDays(last, 1 - BODY_DAYS_COUNT);
  const noon = new Date(`${until}T12:00:00.000Z`);
  const [snapshots, health, load, hearts, activities, profile] = await Promise.all([
    getAthleteSnapshotsInSpan(athleteId, trainingDayIdFromDate(first), until),
    // One day more: the night after a day tells when its evening ended.
    getHealthEntries(athleteId, SLEEP_READING_DAYS + BODY_DAYS_COUNT + 1, addDays(noon, 1)),
    loadAthleteLoad(athleteId, { refDate: noon }),
    prisma.dayHeart.findMany({
      where: { athleteId, date: { gte: addDays(first, -2), lte: last } },
      select: { date: true, bpm: true, battery: true },
    }),
    prisma.activity.findMany({
      where: { athleteId, ...visibleActivityWhere, date: { gte: first, lt: addDays(last, 1) } },
      select: { id: true, type: true, title: true, date: true, duration: true },
      orderBy: { date: 'asc' },
    }),
    prisma.athleteProfile.findUnique({ where: { id: athleteId }, select: { maxHr: true } }),
  ]);
  return { first, snapshots, health, load, hearts, activities, maxHr: profile?.maxHr ?? null };
}

type Rows = Awaited<ReturnType<typeof loadRows>>;

function curvesOf(date: Date, { hearts, health, maxHr }: Rows): DayCurves {
  const heart: Heart | undefined = hearts.find((row) => row.date.getTime() === date.getTime());
  if (!heart) {
    return { bpm: [], battery: [], batterySource: null };
  }
  const bpm = read(heart.bpm);
  if (heart.battery.some((level) => level > 0)) {
    return { bpm, battery: read(heart.battery), batterySource: 'garmin' };
  }
  const battery = batteryOfDay(date, hearts, health, maxHr);
  return { bpm, battery, batterySource: battery.length > 0 ? 'sharpit' : null };
}

function effortOf(snapshot: AthleteSnapshot, day: string, { load }: Rows): V1EffortResponse {
  return projectV1Effort(readEffort(snapshot, load), day, {
    targetBand: targetBandOfDay(
      day,
      { readiness: snapshot.readiness, strain: snapshot.dailyStrain?.strainScore ?? null },
      load.daily,
    ),
  });
}

/** A snapshot kept by an older version may not be readable any more: its day is lost, not the month. */
function readable<T>(snapshot: AthleteSnapshot | undefined, project: (of: AthleteSnapshot) => T) {
  if (!snapshot) {
    return null;
  }
  try {
    return project(snapshot);
  } catch (error) {
    console.error('[body-days]', { day: snapshot.trainingDayId, name: (error as Error)?.name });
    return null;
  }
}

/**
 * A month of recovery and effort ending on `until`, oldest first (ADR-256): the snapshots as they
 * were kept, none rebuilt, so a month costs about what a day did.
 */
export async function loadBodyDays(
  athleteId: string,
  until: string,
  today: string,
): Promise<V1BodyDay[]> {
  const rows = await loadRows(athleteId, until);
  const snapshots = new Map(rows.snapshots.map((snapshot) => [snapshot.trainingDayId, snapshot]));
  const healthByDay = new Map(rows.health.map((row) => [healthDayKey(row.date), row]));
  return Array.from({ length: BODY_DAYS_COUNT }, (_, index) => {
    const date = addDays(rows.first, index);
    const day = trainingDayIdFromDate(date);
    const snapshot = snapshots.get(day);
    return {
      trainingDayId: day,
      recovery: readable(snapshot, (of) => projectV1Recovery(readRecovery(of, healthByDay), day)),
      effort: readable(snapshot, (of) => effortOf(of, day, rows)),
      heart: curvesOf(date, rows),
      measures: dayMeasures(day, healthByDay, day < today),
      sessions: rows.activities
        .filter((activity) => trainingDayIdFromDate(activity.date) === day)
        .map((activity) => ({
          id: activity.id,
          sport: activity.type,
          title: activity.title,
          startMin: activity.date.getUTCHours() * 60 + activity.date.getUTCMinutes(),
          minutes: Math.round((activity.duration ?? 0) / 60),
        })),
    };
  });
}
