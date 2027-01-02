import { isWarmup } from '@sharpit/app/lib/validators/activity';
import type { ActivityType } from '@prisma/client';
import { prisma } from '@sharpit/db/client';
import { resolveStrengthSetMedia } from '@sharpit/app/lib/exercises';
import {
  resolveMovement,
  type MovementPattern,
} from '@sharpit/app/lib/exercises/movement-taxonomy';
import {
  computeFosterSessionLoad,
  fosterSessionLoadToTss,
} from '@sharpit/core/training/foster-session-load';
import { visibleActivityWhere } from '@sharpit/app/lib/query/activity-include';
import { dayKeyFromDate } from '@sharpit/app/lib/date/day-key';
import { sessionIdentityOf } from '@sharpit/server/lib/observation/activity-to-session';
import { loadCoreLoads } from '@sharpit/server/lib/training/load/core-loads';
import { musclesOfSport, type MuscleShares } from './sport-muscles';

/**
 * Muscle freshness (ADR-151): how recovered each muscle is, from the strength sets logged and
 * the endurance sessions done. Computed on read — nothing is stored.
 *
 * Unit: one « hard set » — a working set near failure. A strength block adds `sets` of them
 * (scaled by RPE) to its target muscle and half to the muscles it recruits; an endurance session
 * adds a share of its TSS to the muscles its sport loads. Each muscle sheds that fatigue with
 * its own half-life, and the remaining fatigue is read against the athlete's biggest day.
 */

/** The muscles the exercise catalog names in `target` — the ids the iOS body map draws. */
export const MUSCLES = [
  'abs',
  'pectorals',
  'biceps',
  'glutes',
  'delts',
  'triceps',
  'lats',
  'calves',
  'quads',
  'forearms',
  'hamstrings',
  'spine',
  'traps',
  'adductors',
  'abductors',
  'upper back',
] as const;
export type Muscle = (typeof MUSCLES)[number];

export type MuscleFreshnessState = 'recovered' | 'fatigued' | 'exhausted' | 'calibrating';

export type MuscleFreshness = {
  muscle: Muscle;
  /** 0–100; 100 when the muscle carries no fatigue. */
  freshnessPct: number;
  state: MuscleFreshnessState;
  /** When the muscle was last loaded inside the window, else null. */
  lastLoadedAt: string | null;
  /** When the athlete set this muscle's freshness themselves (ADR-158), else absent. */
  overriddenAt?: string;
};

/** One dose of fatigue on one muscle, in hard sets. */
export type MuscleStimulus = { muscle: Muscle; at: Date; hardSets: number };

export type FreshnessStrengthBlock = {
  exercise: string;
  exerciseCatalogId: string | null;
  sets: number;
  rpe: number | null;
  date: Date;
};

export type FreshnessEnduranceSession = {
  type: ActivityType;
  /** The sport as the watch named it (ADR-224), for one the plan does not hold. */
  sport?: string | null;
  date: Date;
  load: number | null;
  durationSec: number | null;
  /** How hard the athlete says it was, for a session that came without a load. */
  rpe?: number | null;
};

/** How far back fatigue and the athlete's biggest day are read. */
export const FRESHNESS_WINDOW_DAYS = 42;
/** Loading days a muscle needs inside the window before its percentage means anything. */
const CALIBRATION_DAYS = 2;
/** Floor of the reference day, so a first light session never reads as « exhausted ». */
const MIN_CAPACITY_HARD_SETS = 10;
const SECONDARY_SHARE = 0.5;

/** Big muscles take longer to come back than small ones (hours to shed half the fatigue). */
export const HALF_LIFE_HOURS: Record<Muscle, number> = {
  quads: 30,
  hamstrings: 30,
  glutes: 30,
  lats: 30,
  pectorals: 30,
  'upper back': 30,
  spine: 30,
  biceps: 20,
  triceps: 20,
  delts: 20,
  calves: 20,
  abs: 20,
  forearms: 20,
  traps: 20,
  adductors: 20,
  abductors: 20,
};

// shortcut: secondaries follow the target muscle, not the movement (bench and fly both pull in
// triceps); move to the per-motion map the iOS exercise sheet keeps if a muscle reads wrong.
const SECONDARY_BY_TARGET: Record<Muscle, Muscle[]> = {
  pectorals: ['triceps', 'delts'],
  lats: ['biceps', 'upper back'],
  'upper back': ['biceps', 'delts'],
  delts: ['triceps', 'traps'],
  quads: ['glutes'],
  glutes: ['hamstrings', 'quads'],
  hamstrings: ['glutes'],
  spine: ['glutes', 'hamstrings'],
  traps: ['upper back'],
  biceps: ['forearms'],
  triceps: [],
  abs: [],
  calves: [],
  forearms: [],
  adductors: [],
  abductors: [],
};

/** The muscle a movement family works most, for an exercise the catalog has no picture of. */
const TARGET_BY_PATTERN: Record<MovementPattern, Muscle> = {
  SQUAT: 'quads',
  SQUAT_UNILATERAL: 'quads',
  HINGE: 'hamstrings',
  HINGE_UNILATERAL: 'hamstrings',
  HIP_EXTENSION: 'glutes',
  HIP_ABDUCTION: 'abductors',
  HIP_ADDUCTION: 'adductors',
  KNEE_FLEXION: 'hamstrings',
  HORIZONTAL_PUSH: 'pectorals',
  VERTICAL_PUSH: 'delts',
  HORIZONTAL_PULL: 'upper back',
  VERTICAL_PULL: 'lats',
  CALF_RAISE: 'calves',
  ELBOW_FLEXION: 'biceps',
  ELBOW_EXTENSION: 'triceps',
  SHOULDER_ABDUCTION: 'delts',
  SHOULDER_ROTATION: 'delts',
  CARRY: 'forearms',
  CORE_ANTI_EXTENSION: 'abs',
  CORE_ANTI_ROTATION: 'abs',
  CORE_ANTI_LATERAL: 'abs',
  CORE_FLEXION: 'abs',
  CORE_ROTATION: 'abs',
};

/**
 * Hard sets per TSS point each endurance sport puts on the muscles it uses. A run costs the legs
 * about twice what a ride of the same load does: every stride brakes the body (ADR-222).
 */
const ENDURANCE_SETS_PER_TSS: Partial<Record<ActivityType, MuscleShares>> = {
  RUN: { quads: 1 / 14, calves: 1 / 12, hamstrings: 1 / 20, glutes: 1 / 24 },
  BIKE: { quads: 1 / 35, glutes: 1 / 50, hamstrings: 1 / 80, calves: 1 / 100 },
  SWIM: { lats: 1 / 40, delts: 1 / 40, triceps: 1 / 60, 'upper back': 1 / 60 },
  HIKE: { quads: 1 / 50, calves: 1 / 60, glutes: 1 / 60 },
};
/** TSS of an hour at an easy pace, for a session that came without a load nor a feeling. */
const EASY_TSS_PER_HOUR = 50;

const MUSCLE_IDS = new Set<string>(MUSCLES);
const HOUR_MS = 3_600_000;

function isMuscle(value: string | null | undefined): value is Muscle {
  return typeof value === 'string' && MUSCLE_IDS.has(value);
}

/** RPE 8 is a working set; an unrated set counts a little under one. */
function rpeFactor(rpe: number | null): number {
  if (rpe === null) {
    return 0.85;
  }
  return Math.min(1.2, Math.max(0.5, rpe / 8));
}

/** The fatigue one logged block puts on the muscles: its target in full, recruits at half. */
export function strengthStimuli(block: FreshnessStrengthBlock): MuscleStimulus[] {
  // A stretch carries the catalog's target muscle but tires nothing.
  if (/stretch|étirement|etirement/i.test(block.exercise)) {
    return [];
  }
  const movement = resolveMovement(block);
  if (movement?.intent === 'MOBILITY') {
    return [];
  }
  const pictured = resolveStrengthSetMedia(block)?.target;
  const target =
    isMuscle(pictured) || !movement?.pattern ? pictured : TARGET_BY_PATTERN[movement.pattern];
  if (!isMuscle(target) || block.sets <= 0) {
    return [];
  }
  const hardSets = block.sets * rpeFactor(block.rpe);
  return [
    { muscle: target, at: block.date, hardSets },
    ...SECONDARY_BY_TARGET[target].map((muscle) => ({
      muscle,
      at: block.date,
      hardSets: hardSets * SECONDARY_SHARE,
    })),
  ];
}

function enduranceTss({ load, durationSec, rpe }: FreshnessEnduranceSession): number {
  const seconds = durationSec ?? 0;
  if (load !== null) {
    return load;
  }
  return rpe
    ? fosterSessionLoadToTss(computeFosterSessionLoad(seconds, rpe))
    : (seconds / 3600) * EASY_TSS_PER_HOUR;
}

/** The fatigue an endurance session puts on the muscles its sport uses; a triathlon splits it. */
export function enduranceStimuli(session: FreshnessEnduranceSession): MuscleStimulus[] {
  const tss = enduranceTss(session);
  if (tss <= 0) {
    return [];
  }
  const legs: [MuscleShares | undefined, number][] =
    session.type === 'TRIATHLON'
      ? (['SWIM', 'BIKE', 'RUN'] as const).map((leg) => [ENDURANCE_SETS_PER_TSS[leg], tss / 3])
      : [[ENDURANCE_SETS_PER_TSS[session.type] ?? musclesOfSport(session.sport) ?? undefined, tss]];
  return legs.flatMap(([shares, legTss]) =>
    Object.entries(shares ?? {}).map(([muscle, perTss]) => ({
      muscle: muscle as Muscle,
      at: session.date,
      hardSets: legTss * (perTss ?? 0),
    })),
  );
}

function stateFor(freshnessPct: number): Exclude<MuscleFreshnessState, 'calibrating'> {
  if (freshnessPct >= 80) {
    return 'recovered';
  }
  if (freshnessPct >= 40) {
    return 'fatigued';
  }
  return 'exhausted';
}

/**
 * The athlete's word over the computation, muscle by muscle (ADR-158): their freshness, its
 * state, and when they said it. Muscles they did not set stay as computed.
 */
export function applyFreshnessOverrides(
  muscles: readonly MuscleFreshness[],
  overrides: Partial<Record<Muscle, { freshnessPct: number; at: string }>>,
): MuscleFreshness[] {
  return muscles.map((entry) => {
    const override = overrides[entry.muscle];
    return override
      ? {
          ...entry,
          freshnessPct: override.freshnessPct,
          state: stateFor(override.freshnessPct),
          overriddenAt: override.at,
        }
      : entry;
  });
}

/** One muscle's doses over the window: its biggest day, and on how many days it was loaded. */
export function musclePast(
  doses: readonly MuscleStimulus[],
  asOf: Date,
): { doses: MuscleStimulus[]; capacity: number; isCalibrated: boolean } {
  const windowStart = asOf.getTime() - FRESHNESS_WINDOW_DAYS * 24 * HOUR_MS;
  const inWindow = doses.filter(
    (s) => s.at.getTime() <= asOf.getTime() && s.at.getTime() >= windowStart && s.hardSets > 0,
  );
  const byDay = new Map<string, number>();
  for (const dose of inWindow) {
    const day = dose.at.toISOString().slice(0, 10);
    byDay.set(day, (byDay.get(day) ?? 0) + dose.hardSets);
  }
  return {
    doses: inWindow,
    capacity: Math.max(MIN_CAPACITY_HARD_SETS, ...byDay.values()),
    isCalibrated: byDay.size >= CALIBRATION_DAYS,
  };
}

/** What is left at `asOf` of the fatigue these doses put on a muscle, in hard sets. */
export function residualFatigue(
  doses: readonly MuscleStimulus[],
  muscle: Muscle,
  asOf: Date,
): number {
  return doses.reduce((sum, dose) => {
    const hours = (asOf.getTime() - dose.at.getTime()) / HOUR_MS;
    return sum + dose.hardSets * 0.5 ** (hours / HALF_LIFE_HOURS[muscle]);
  }, 0);
}

export function freshnessFrom(residual: number, capacity: number): number {
  return Math.round(100 * Math.max(0, 1 - residual / capacity));
}

/** Freshness of every muscle at `asOf`, from the doses given (those after `asOf` are ignored). */
export function computeMuscleFreshness(stimuli: MuscleStimulus[], asOf: Date): MuscleFreshness[] {
  return MUSCLES.map((muscle) => {
    const { doses, capacity, isCalibrated } = musclePast(
      stimuli.filter((s) => s.muscle === muscle),
      asOf,
    );
    const last = doses.reduce<Date | null>(
      (latest, d) => (latest && latest > d.at ? latest : d.at),
      null,
    );
    const lastLoadedAt = last?.toISOString() ?? null;
    if (!isCalibrated) {
      return { muscle, freshnessPct: 100, state: 'calibrating' as const, lastLoadedAt };
    }
    const freshnessPct = freshnessFrom(residualFatigue(doses, muscle, asOf), capacity);
    return { muscle, freshnessPct, state: stateFor(freshnessPct), lastLoadedAt };
  });
}

/** A session done, with what it put on each muscle. */
export type LoadedSession = {
  id: string;
  type: ActivityType;
  date: Date;
  rpe: number | null;
  stimuli: MuscleStimulus[];
};

/** The strength sets and endurance sessions done between two moments, as fatigue on the muscles. */
export async function loadMuscleSessions(
  athleteId: string,
  since: Date,
  asOf: Date,
): Promise<LoadedSession[]> {
  const activities = await prisma.activity.findMany({
    where: { athleteId, ...visibleActivityWhere, date: { gte: since, lte: asOf } },
    select: {
      type: true,
      sport: true,
      date: true,
      garminId: true,
      stravaId: true,
      id: true,
      load: true,
      duration: true,
      rpe: true,
      strengthSets: {
        select: { exercise: true, exerciseCatalogId: true, sets: true, rpe: true, kind: true },
      },
    },
  });

  // A sport the plan does not hold has no load of its own: the Core scored it from the heart.
  const named = activities.filter(({ sport }) => musclesOfSport(sport));
  const coreLoads =
    named.length > 0
      ? await loadCoreLoads(athleteId, [...new Set(named.map(({ date }) => dayKeyFromDate(date)))])
      : new Map<string, number>();
  const loadOf = (activity: (typeof activities)[number]) =>
    (musclesOfSport(activity.sport) && coreLoads.get(sessionIdentityOf(activity).externalId)) ||
    activity.load;

  const stimuliOf = (activity: (typeof activities)[number]): MuscleStimulus[] =>
    // A HIIT the watch recorded holds no logged set: it reads as the sport it is.
    activity.type === 'STRENGTH' &&
    (activity.strengthSets.length > 0 || !musclesOfSport(activity.sport))
      ? activity.strengthSets
          // A warm-up loads no muscle; a set to failure without an RPE reads as RPE 10 (ADR-163).
          .filter((set) => !isWarmup(set))
          .flatMap((set) =>
            strengthStimuli({
              ...set,
              rpe: set.rpe ?? (set.kind === 'FAILURE' ? 10 : activity.rpe),
              date: activity.date,
            }),
          )
      : enduranceStimuli({
          ...activity,
          load: loadOf(activity),
          durationSec: activity.duration,
        });
  return activities.map((activity) => ({
    id: activity.id,
    type: activity.type,
    date: activity.date,
    rpe: activity.rpe,
    stimuli: stimuliOf(activity),
  }));
}

/** Reads the window's sessions, and scores every muscle at `asOf`. */
export async function loadMuscleFreshness(
  athleteId: string,
  asOf: Date,
): Promise<MuscleFreshness[]> {
  const since = new Date(asOf.getTime() - FRESHNESS_WINDOW_DAYS * 24 * HOUR_MS);
  const sessions = await loadMuscleSessions(athleteId, since, asOf);
  return computeMuscleFreshness(
    sessions.flatMap(({ stimuli }) => stimuli),
    asOf,
  );
}
