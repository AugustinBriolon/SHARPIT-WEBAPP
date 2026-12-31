import {
  acceptsTransferredEstimate,
  resolveMovement,
} from '@sharpit/app/lib/exercises/movement-taxonomy';
import { resolveExerciseMedia } from '@sharpit/app/lib/exercises/resolve';
import { highestPrescribable } from '@sharpit/server/lib/plan-gate/rules/strength-completeness';
import { exerciseKey, type LiftDay } from '@sharpit/server/lib/strength/exercise-history';
import type { StrengthDose } from './strength-dose';

/**
 * « Squat gobelet » and « Gobelet Squat (Tempo lent) » are one movement, found by the label, then
 * by the picture the label leads to; a label nothing knows is its own.
 */
export function movementKey(exercise: string, exerciseCatalogId?: string | null): string {
  const movement =
    resolveMovement({ exercise, exerciseCatalogId }) ??
    resolveMovement({
      exercise,
      exerciseCatalogId: resolveExerciseMedia(exercise)?.catalogId,
    });
  return movement?.id ?? exerciseKey(exercise);
}

export type StrengthLog = ReadonlyMap<string, readonly LiftDay[]>;

/** The days each movement was done, newest first. */
export function strengthLog(days: readonly LiftDay[]): StrengthLog {
  const log = new Map<string, LiftDay[]>();
  for (const day of [...days].sort((a, b) => b.date.localeCompare(a.date))) {
    const key = movementKey(day.exercise, day.exerciseCatalogId);
    log.set(key, [...(log.get(key) ?? []), day]);
  }
  return log;
}

const DAY_MS = 86_400_000;
/** Past three weeks off a movement the load comes back lighter; past three months it is unknown. */
const STALE_DAYS = 21;
const FORGOTTEN_DAYS = 90;

export function daysSince(day: LiftDay, start: Date): number {
  return Math.round((start.getTime() - new Date(`${day.date}T12:00:00`).getTime()) / DAY_MS);
}

export function recentDays(log: StrengthLog, exercise: string, start: Date): readonly LiftDay[] {
  return (log.get(movementKey(exercise)) ?? []).filter((day) => {
    const age = daysSince(day, start);
    return age >= 0 && age <= FORGOTTEN_DAYS;
  });
}

/** Epley's estimate drifts past a dozen repetitions: beyond, the load is kept, not converted. */
const MAX_REPS_TO_CONVERT = 12;
const STEP = 1.025;
const BACK_OFF = 0.9;

const reserveOf = (day: LiftDay) => (day.rpe === null ? null : Math.max(0, 10 - day.rpe));

/** Down to the half kilo: rounding up would pass what the athlete is known to lift. */
const roundDown = (kg: number) => Math.max(0.5, Math.floor(kg * 2 + 1e-6) / 2);

const wasTooHard = (day: LiftDay) => reserveOf(day) === 0;

/**
 * The load of a set of `reps` with `reserve` left, from the days the exercise was done: the last
 * one converted to today's repetitions, then a step up when it left room, a tenth off when the
 * last two went to the limit or the exercise was dropped for three weeks. Null when unknown.
 */
export function nextLoadKg(
  days: readonly LiftDay[],
  dose: Pick<StrengthDose, 'reps' | 'reserve' | 'deload'>,
  start: Date,
): number | null {
  const [last, before] = days;
  if (!last?.weightKg || last.reps <= 0) {
    return null;
  }
  const best = Math.max(...days.map((day) => day.weightKg ?? 0));
  // Unrated, the sets are taken to have left what was asked: only the repetitions convert.
  const reserve = reserveOf(last) ?? dose.reserve;
  const converted =
    last.reps <= MAX_REPS_TO_CONVERT
      ? (last.weightKg * (1 + (last.reps + reserve) / 30)) / (1 + (dose.reps + dose.reserve) / 30)
      : last.weightKg;

  if (daysSince(last, start) > STALE_DAYS || (wasTooHard(last) && before && wasTooHard(before))) {
    return roundDown(Math.min(converted, last.weightKg * BACK_OFF));
  }
  if (dose.deload || reserve < dose.reserve) {
    return roundDown(Math.min(converted, last.weightKg));
  }
  return roundDown(Math.min(converted * STEP, highestPrescribable(best)));
}

/** Past this, more repetitions no longer make up for a load that cannot rise. */
const MAX_LOADED_REPS = 15;
/** With no load ever logged and light dumbbells, a heavy set of five would be five easy ones. */
const FIRST_REPS_AT_HOME = 10;

/**
 * The load of a set, and the repetitions that leave `reserve` at that load. A load held back, by the
 * step a week may take or by the heaviest dumbbell at home, is made up for: five repetitions at a
 * weight lifted twelve times train nothing. At the heaviest one, a repetition is gained each time.
 */
export function nextLoadedSet(
  days: readonly LiftDay[],
  dose: Pick<StrengthDose, 'reps' | 'reserve' | 'deload'>,
  start: Date,
  maxKg: number | null,
): { weightKg: number | null; reps: number; isAtMost: boolean } {
  const [last] = days;
  const free = nextLoadKg(days, dose, start);
  if (free === null || !last?.weightKg) {
    const reps = maxKg ? Math.max(dose.reps, FIRST_REPS_AT_HOME) : dose.reps;
    return { weightKg: null, reps, isAtMost: false };
  }
  const isAtMost = maxKg !== null && free >= maxKg;
  const weightKg = isAtMost ? maxKg : free;
  if (dose.deload || daysSince(last, start) > STALE_DAYS || wasTooHard(last)) {
    return { weightKg, reps: dose.reps, isAtMost };
  }
  const single = last.weightKg * (1 + (last.reps + (reserveOf(last) ?? dose.reserve)) / 30);
  const kept = Math.floor(30 * (single / weightKg - 1) - dose.reserve + 1e-6);
  const gained = isAtMost && last.weightKg >= weightKg ? last.reps + 1 : 0;
  const reps = Math.min(MAX_LOADED_REPS, Math.max(dose.reps, kept, gained));
  return { weightKg, reps, isAtMost };
}

/** Whether a load can be written for this exercise: never a technique-limited lift. */
export function takesLoad(exercise: string): boolean {
  const movement = resolveMovement({ exercise });
  return movement !== null && movement.modality !== 'BAND' && acceptsTransferredEstimate(movement);
}

/** One repetition more than last time inside the range; the bottom of it when starting or back. */
export function nextReps(
  days: readonly LiftDay[],
  [low, high]: readonly [number, number],
  start: Date,
  deload: boolean,
): number {
  const [last] = days;
  if (!last || last.reps <= 0 || daysSince(last, start) > STALE_DAYS) {
    return low;
  }
  const step = deload || wasTooHard(last) ? 0 : 1;
  return Math.min(high, Math.max(low, last.reps + step));
}

const HOLD_STEP_SEC = 5;

export function nextHoldSec(
  days: readonly LiftDay[],
  [low, high]: readonly [number, number],
  start: Date,
  deload: boolean,
): number {
  const [last] = days;
  if (!last?.durationSec || daysSince(last, start) > STALE_DAYS) {
    return low;
  }
  return Math.min(high, Math.max(low, last.durationSec + (deload ? 0 : HOLD_STEP_SEC)));
}
