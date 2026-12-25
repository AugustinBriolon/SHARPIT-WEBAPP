import type { GateContext } from '@sharpit/app/lib/plan-gate/types';

/**
 * The coach's knowledge base (ADR-207): what changes with an athlete's level, from a first week of
 * training to a high-level season. One table per question a coach answers before writing a week —
 * who is this athlete, how much quality can they take, how long may a session run, how much
 * strength — so the engine and its audit read the same answers.
 */

export const ATHLETE_LEVELS = ['novice', 'intermediate', 'advanced', 'elite'] as const;
export type AthleteLevel = (typeof ATHLETE_LEVELS)[number];

/** Weekly load over the last four weeks that starts each level (TSS a week). */
export const LEVEL_FROM_WEEKLY_LOAD: Record<Exclude<AthleteLevel, 'novice'>, number> = {
  intermediate: 60,
  advanced: 200,
  elite: 450,
};

/**
 * The athlete's level, read from what they carry: the weekly load of the last four weeks. With no
 * load, what they said of their practice (ADR-218); without that, an athlete who knows their
 * thresholds and asked for hard weeks is not a beginner; everyone else starts as one — the safe
 * side of a first week.
 */
export function athleteLevel(input: {
  chronicWeeklyLoad: number;
  hasThresholds: boolean;
  wantedIntensity?: string | null;
  /** What the athlete's own words put them at (ADR-218): read only when nothing was recorded. */
  declared?: AthleteLevel | null;
}): AthleteLevel {
  const load = input.chronicWeeklyLoad;
  if (load === 0 && input.declared) {
    return input.declared;
  }
  if (load >= LEVEL_FROM_WEEKLY_LOAD.elite) {
    return 'elite';
  }
  if (load >= LEVEL_FROM_WEEKLY_LOAD.advanced) {
    return 'advanced';
  }
  if (load >= LEVEL_FROM_WEEKLY_LOAD.intermediate) {
    return 'intermediate';
  }
  const experienced =
    load === 0 &&
    input.hasThresholds &&
    (input.wantedIntensity === 'hard' || input.wantedIntensity === 'max');
  return experienced ? 'intermediate' : 'novice';
}

/** Weekly load of the four weeks before `start`, from the Gate's daily history. */
export function chronicLoad(stress: GateContext['dailyTrainingStress'], start: Date): number {
  const to = start.getTime();
  const from = to - 28 * 86_400_000;
  let total = 0;
  for (const entry of stress) {
    const time = entry.date.getTime();
    if (time >= from && time < to) {
      total += entry.load ?? 0;
    }
  }
  return total / 4;
}

type Hard = 'TEMPO' | 'THRESHOLD' | 'VO2MAX';

export type LevelRules = {
  /** The efforts a hard session may take: a novice learns tempo before threshold and VO2max. */
  efforts: readonly Hard[];
  /** Hard sessions a week, at most. */
  maxHard: number;
  /** Minutes of work per hard session, floor and ceiling, by effort. */
  dose: Record<Hard, readonly [number, number]>;
  /** What a session's longest length is multiplied by (the advanced athlete is the reference). */
  lengthScale: number;
  /** What a repeat's length is multiplied by: a novice's are half as long. */
  repScale: number;
  /** Repeats beyond the reference count a session may hold. */
  extraReps: number;
  /** Sets added to (or taken from) each loaded strength exercise. */
  strengthSets: number;
  /** Exercises added to a strength session: a high-level athlete's is longer by movements, not sets. */
  strengthExtras: number;
  /** The longest run of the week, in minutes. */
  longRunMax: number;
  /** Second sessions a week, when the athlete asks for more sessions than the week has days. */
  maxDoubles: number;
  /** Minutes run off the bike in a triathlete's brick; 0: no brick at this level. */
  brickRunMin: number;
};

export const LEVEL_RULES: Record<AthleteLevel, LevelRules> = {
  novice: {
    efforts: ['TEMPO'],
    maxHard: 1,
    dose: { TEMPO: [10, 25], THRESHOLD: [8, 20], VO2MAX: [6, 12] },
    lengthScale: 0.6,
    repScale: 0.5,
    extraReps: 0,
    strengthSets: -1,
    strengthExtras: 0,
    longRunMax: 60,
    maxDoubles: 0,
    brickRunMin: 0,
  },
  intermediate: {
    // Short hard repeats too (ADR-228): their dose is small, and a year without them is dull.
    efforts: ['TEMPO', 'THRESHOLD', 'VO2MAX'],
    maxHard: 2,
    dose: { TEMPO: [20, 45], THRESHOLD: [16, 40], VO2MAX: [10, 24] },
    lengthScale: 0.85,
    repScale: 1,
    extraReps: 0,
    strengthSets: 0,
    strengthExtras: 0,
    longRunMax: 120,
    maxDoubles: 0,
    brickRunMin: 15,
  },
  advanced: {
    efforts: ['TEMPO', 'THRESHOLD', 'VO2MAX'],
    maxHard: 3,
    dose: { TEMPO: [30, 60], THRESHOLD: [24, 50], VO2MAX: [15, 30] },
    lengthScale: 1,
    repScale: 1,
    extraReps: 0,
    strengthSets: 0,
    strengthExtras: 0,
    longRunMax: 150,
    maxDoubles: 2,
    brickRunMin: 20,
  },
  elite: {
    efforts: ['TEMPO', 'THRESHOLD', 'VO2MAX'],
    maxHard: 3,
    dose: { TEMPO: [40, 75], THRESHOLD: [30, 60], VO2MAX: [18, 36] },
    lengthScale: 1.2,
    repScale: 1,
    extraReps: 2,
    strengthSets: 0,
    strengthExtras: 2,
    longRunMax: 180,
    maxDoubles: 3,
    brickRunMin: 30,
  },
};

/** The effort a level may train, falling back to the hardest it is allowed. */
export function effortFor(level: AthleteLevel, wanted: Hard): Hard {
  const { efforts } = LEVEL_RULES[level];
  return efforts.includes(wanted) ? wanted : efforts[efforts.length - 1];
}
