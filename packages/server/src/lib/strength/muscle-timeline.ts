import type { ActivityType, SessionIntensity } from '@prisma/client';
import { prisma } from '@sharpit/db/client';
import { strengthPrescriptionSchema } from '@sharpit/app/lib/planned-session/strength/strength-prescription';
import { INTENSITY_FACTOR } from '@sharpit/server/lib/coach/plan/week-engine/session-library';
import {
  FRESHNESS_WINDOW_DAYS,
  HALF_LIFE_HOURS,
  MUSCLES,
  applyFreshnessOverrides,
  computeMuscleFreshness,
  enduranceStimuli,
  freshnessFrom,
  loadMuscleSessions,
  musclePast,
  residualFatigue,
  strengthStimuli,
  type LoadedSession,
  type Muscle,
  type MuscleFreshness,
  type MuscleStimulus,
} from './muscle-freshness';
import {
  loadMuscleFreshnessOverrides,
  type MuscleFreshnessOverride,
} from './muscle-freshness-override';

/**
 * Each muscle's freshness through time (ADR-265): two days back from what was done, three days
 * ahead from what the plan holds. Every time here is the athlete's wall clock written as UTC, as
 * the sessions are stored.
 */

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const DAYS_BACK = 2;
const DAYS_AHEAD = 3;
const STEP_HOURS = 3;
/** Past it a dose weighs under two hundredths of what it was: it is no source worth naming. */
const SOURCE_DAYS = 7;
/** A session planned without an hour: the end of the working day, when most are done. */
const DEFAULT_START = '18:00';

export type PlannedForMuscles = {
  id: string;
  type: ActivityType;
  title: string | null;
  date: Date;
  startTime: string | null;
  durationMin: number | null;
  load: number | null;
  intensity: SessionIntensity | null;
  strengthPrescription: unknown;
};

export type TimelineSession = {
  id: string;
  type: ActivityType;
  title: string | null;
  at: string;
  isPlanned: boolean;
  /** Hard sets on each muscle it loads. */
  doses: Partial<Record<Muscle, number>>;
};

export type MuscleTimeline = {
  now: string;
  /** Moments of the curves; a session has one just before it and one at it. */
  times: string[];
  /** A muscle still calibrating has no curve. */
  freshness: Partial<Record<Muscle, number[]>>;
  sessions: TimelineSession[];
  /** For a source's share of what is left at any moment. */
  halfLifeHours: Record<Muscle, number>;
};

/** How hard a strength session of each intensity feels, when its sets do not say (out of 10). */
const EXPECTED_STRENGTH_RPE: Record<SessionIntensity, number> = {
  RECOVERY: 3,
  ENDURANCE: 5,
  TEMPO: 6,
  THRESHOLD: 8,
  VO2MAX: 9,
  RACE: 9,
};
const USUAL_STRENGTH_RPE = EXPECTED_STRENGTH_RPE.ENDURANCE;
const MIN_RATED_SESSIONS = 3;
const MAX_FELT_BIAS = 2;

/** How much easier or harder than expected this athlete's strength sessions feel to them. */
export function strengthFeltBias(done: readonly Pick<LoadedSession, 'type' | 'rpe'>[]): number {
  const rated = done
    .flatMap(({ type, rpe }) => (type === 'STRENGTH' && rpe !== null ? [rpe] : []))
    .sort((a, b) => a - b);
  if (rated.length < MIN_RATED_SESSIONS) {
    return 0;
  }
  const bias = rated[Math.floor(rated.length / 2)]! - USUAL_STRENGTH_RPE;
  return Math.max(-MAX_FELT_BIAS, Math.min(MAX_FELT_BIAS, bias));
}

/** The load the plan gives a session, else its hours at its intensity (the week engine's factors). */
function plannedTss({
  load,
  durationMin,
  intensity,
}: Pick<PlannedForMuscles, 'load' | 'durationMin' | 'intensity'>): number {
  if (load !== null) {
    return load;
  }
  const effort = intensity === 'RACE' ? 'THRESHOLD' : (intensity ?? 'ENDURANCE');
  return ((durationMin ?? 0) / 60) * INTENSITY_FACTOR[effort] ** 2 * 100;
}

/** What a planned session will put on the muscles, at the moment it is planned. */
export function plannedStimuli(
  session: PlannedForMuscles,
  at: Date,
  feltBias: number,
): MuscleStimulus[] {
  if (session.type !== 'STRENGTH') {
    return enduranceStimuli({
      type: session.type,
      date: at,
      load: plannedTss(session),
      durationSec: null,
    });
  }
  const prescription = strengthPrescriptionSchema.safeParse(session.strengthPrescription);
  if (!prescription.success) {
    return [];
  }
  const expected = EXPECTED_STRENGTH_RPE[session.intensity ?? 'ENDURANCE'] + feltBias;
  return prescription.data.sets.flatMap((set) =>
    set.intent === 'MOBILITY'
      ? []
      : strengthStimuli({
          exercise: set.exercise,
          exerciseCatalogId: set.exerciseCatalogId ?? null,
          sets: set.sets,
          rpe: expected,
          date: at,
        }),
  );
}

/**
 * When a planned session will load the muscles; null once it is too late for it. One of today
 * whose hour has gone by undone is still expected, an hour from now.
 */
export function plannedMoment(
  { date, startTime }: Pick<PlannedForMuscles, 'date' | 'startTime'>,
  now: Date,
): Date | null {
  const day = date.toISOString().slice(0, 10);
  const start = new Date(`${day}T${startTime ?? DEFAULT_START}:00.000Z`);
  if (Number.isNaN(start.getTime()) || start > now) {
    return Number.isNaN(start.getTime()) ? null : start;
  }
  const late = new Date(now.getTime() + HOUR_MS);
  return late.toISOString().slice(0, 10) === day ? late : null;
}

/** Without the ones already done but not linked to the plan: counted twice, they tired twice. */
export function stillToDo<T extends Pick<PlannedForMuscles, 'type' | 'date'>>(
  planned: readonly T[],
  done: readonly Pick<LoadedSession, 'type' | 'date'>[],
): T[] {
  const key = (type: ActivityType, date: Date) => `${type}:${date.toISOString().slice(0, 10)}`;
  const isDone = new Set(done.map(({ type, date }) => key(type, date)));
  return planned.filter(({ type, date }) => !isDone.has(key(type, date)));
}

function dosesOf(stimuli: readonly MuscleStimulus[]): TimelineSession['doses'] {
  const doses: TimelineSession['doses'] = {};
  for (const { muscle, hardSets } of stimuli) {
    doses[muscle] = Math.round(((doses[muscle] ?? 0) + hardSets) * 100) / 100;
  }
  return doses;
}

const startOfDay = (at: Date) => new Date(`${at.toISOString().slice(0, 10)}T00:00:00.000Z`);

/** The days shown around one: two before it, and up to the end of the second after it. */
export function timelineSpan(asOf: Date): { from: Date; to: Date } {
  const day = startOfDay(asOf).getTime();
  return { from: new Date(day - DAYS_BACK * DAY_MS), to: new Date(day + DAYS_AHEAD * DAY_MS) };
}

function timesOf(from: Date, to: Date, now: Date, sessions: readonly Date[]): Date[] {
  const times = new Set<number>();
  for (let at = from.getTime(); at <= to.getTime(); at += STEP_HOURS * HOUR_MS) {
    times.add(at);
  }
  for (const at of [now, ...sessions].map((date) => date.getTime())) {
    if (at >= from.getTime() && at <= to.getTime()) {
      times.add(at);
    }
  }
  for (const at of sessions.map((date) => date.getTime())) {
    if (at > from.getTime() && at <= to.getTime()) {
      times.add(at - 1);
    }
  }
  return [...times].sort((a, b) => a - b).map((at) => new Date(at));
}

/**
 * One muscle through time. What the athlete said of it (ADR-158) replaces the past from now on:
 * that fatigue fades as any other, and the sessions to come add theirs.
 */
function curve(
  muscle: Muscle,
  doses: readonly MuscleStimulus[],
  times: readonly Date[],
  now: Date,
  override: MuscleFreshnessOverride | undefined,
): number[] | null {
  const present = musclePast(doses, now);
  const coming = doses.filter(({ at }) => at > now);
  const said: MuscleStimulus[] | null = override
    ? [{ muscle, at: now, hardSets: (1 - override.freshnessPct / 100) * present.capacity }]
    : null;
  if (!present.isCalibrated && !said && coming.length === 0) {
    return null;
  }
  return times.map((at) => {
    if (said && at >= now) {
      const since = [...said, ...coming.filter((dose) => dose.at <= at)];
      return freshnessFrom(residualFatigue(since, muscle, at), present.capacity);
    }
    const past = musclePast(doses, at);
    return freshnessFrom(residualFatigue(past.doses, muscle, at), past.capacity);
  });
}

export function buildMuscleTimeline({
  done,
  planned,
  overrides,
  asOf,
  now,
}: {
  done: readonly LoadedSession[];
  planned: readonly PlannedForMuscles[];
  overrides: Partial<Record<Muscle, MuscleFreshnessOverride>>;
  asOf: Date;
  now: Date;
}): MuscleTimeline {
  const { from, to } = timelineSpan(asOf);
  const feltBias = strengthFeltBias(done);
  const coming = stillToDo(planned, done).flatMap((session) => {
    const at = plannedMoment(session, now);
    return at ? [{ session, at, stimuli: plannedStimuli(session, at, feltBias) }] : [];
  });
  const stimuli = [...done, ...coming].flatMap((session) => session.stimuli);
  const loading = [
    ...done
      .filter((session) => session.stimuli.length > 0)
      .map(({ id, type, date, stimuli: own }) => ({
        session: { id, type, title: null },
        at: date,
        isPlanned: false,
        stimuli: own,
      })),
    ...coming.map((session) => ({ ...session, isPlanned: true })),
  ];
  const times = timesOf(
    from,
    to,
    now,
    loading.map(({ at }) => at),
  );
  const freshness: MuscleTimeline['freshness'] = {};
  for (const muscle of MUSCLES) {
    const doses = stimuli.filter((dose) => dose.muscle === muscle);
    const values = curve(muscle, doses, times, now, overrides[muscle]);
    if (values) {
      freshness[muscle] = values;
    }
  }
  return {
    now: now.toISOString(),
    times: times.map((at) => at.toISOString()),
    freshness,
    sessions: loading
      .filter(({ at }) => at.getTime() >= from.getTime() - SOURCE_DAYS * DAY_MS && at <= to)
      .sort((a, b) => a.at.getTime() - b.at.getTime())
      .map(({ session, at, isPlanned, stimuli: own }) => ({
        id: session.id,
        type: session.type,
        title: session.title,
        at: at.toISOString(),
        isPlanned,
        doses: dosesOf(own),
      })),
    halfLifeHours: HALF_LIFE_HOURS,
  };
}

/** The muscles at `asOf`, and through the days around it. */
export async function loadMuscleDay(
  athleteId: string,
  asOf: Date,
  now: Date,
): Promise<{ muscles: MuscleFreshness[]; timeline: MuscleTimeline }> {
  const { from, to } = timelineSpan(asOf);
  const [done, planned, overrides] = await Promise.all([
    loadMuscleSessions(
      athleteId,
      new Date(from.getTime() - FRESHNESS_WINDOW_DAYS * DAY_MS),
      to < now ? to : now,
    ),
    to < now
      ? []
      : prisma.plannedSession.findMany({
          where: {
            athleteId,
            completed: false,
            activityId: null,
            date: { gte: startOfDay(now), lt: to },
          },
          select: {
            id: true,
            type: true,
            title: true,
            date: true,
            startTime: true,
            durationMin: true,
            load: true,
            intensity: true,
            strengthPrescription: true,
          },
        }),
    loadMuscleFreshnessOverrides(athleteId),
  ]);
  const computed = computeMuscleFreshness(
    done.flatMap(({ stimuli }) => stimuli),
    asOf,
  );
  return {
    // What was said of a muscle is about now: a day gone by keeps what was computed.
    muscles: asOf < now ? computed : applyFreshnessOverrides(computed, overrides),
    timeline: buildMuscleTimeline({ done, planned, overrides, asOf, now }),
  };
}
