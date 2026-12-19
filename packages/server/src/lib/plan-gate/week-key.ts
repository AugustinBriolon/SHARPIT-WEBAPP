import { addDays } from 'date-fns';
import type { GateContext, GateProposal } from '@sharpit/app/lib/plan-gate/types';
import {
  computeTrainingLoad,
  type TrainingLoadResult,
} from '@sharpit/server/lib/training/load/training-load';

/**
 * One week key and one load reading for the Gate and the week engine (ADR-203).
 *
 * Five rules and the engine each had their own week key, some through `toISOString()`: on a clock
 * east of UTC that named the Sunday before (« semaine du 13 » for Monday the 14th). Here the key is
 * the local calendar's Monday, which is what every one of them meant; the server runs on UTC,
 * where all the old keys agreed with it.
 */

const DAY_MS = 86_400_000;

/**
 * The load history the Gate can read for a window: its oldest look-back is the 42-day chronic load
 * of a Monday up to a week before the window, so 56 days before the window holds every day any
 * rule reads (ADR-203, ADR-206).
 */
export const GATE_LOAD_LOOKBACK_DAYS = 56;
const dayKeys = new Map<number, string>();

/** The local calendar day of an instant as a day number since 1970-01-01. */
function localDayNumber(date: Date): number {
  return Math.floor((date.getTime() - date.getTimezoneOffset() * 60_000) / DAY_MS);
}

/** yyyy-MM-dd of a day number, worked out once per day. */
function keyOfDayNumber(day: number): string {
  let key = dayKeys.get(day);
  if (key === undefined) {
    key = new Date(day * DAY_MS).toISOString().slice(0, 10);
    if (dayKeys.size >= 100_000) {
      dayKeys.clear();
    }
    dayKeys.set(day, key);
  }
  return key;
}

/** The local calendar day, yyyy-MM-dd. */
export function dayKeyOf(date: Date): string {
  return keyOfDayNumber(localDayNumber(date));
}

/** The Monday of the local week holding `date`, yyyy-MM-dd (1970-01-01 was a Thursday). */
export function weekKeyOf(date: Date): string {
  const day = localDayNumber(date);
  return keyOfDayNumber(day - ((((day + 3) % 7) + 7) % 7));
}

const loads = new WeakMap<object, Map<string, TrainingLoadResult>>();

/**
 * `computeTrainingLoad` on a context's history at `ref`, read once per history and day: the
 * engine judges a week several times and every pass read the same days again.
 */
export function trainingLoadAt(
  stress: GateContext['dailyTrainingStress'],
  ref: Date,
): TrainingLoadResult {
  const byDay = loads.get(stress) ?? new Map<string, TrainingLoadResult>();
  loads.set(stress, byDay);
  const key = dayKeyOf(ref);
  const known = byDay.get(key);
  if (known) {
    return known;
  }
  const result = computeTrainingLoad([...stress], ref);
  byDay.set(key, result);
  return result;
}

/** A week the window holds at least this many days of: what a week-level dose rule judges. */
const MIN_WINDOW_DAYS_IN_WEEK = 5;

/** The weeks a whole-plan window covers enough of to be judged as weeks. */
export function judgedWeeks(window: NonNullable<GateContext['planWindow']>): Set<string> {
  const daysByWeek = new Map<string, number>();
  for (let offset = 0; offset < window.days; offset++) {
    const key = weekKeyOf(addDays(window.start, offset));
    daysByWeek.set(key, (daysByWeek.get(key) ?? 0) + 1);
  }
  return new Set(
    [...daysByWeek].filter(([, days]) => days >= MIN_WINDOW_DAYS_IN_WEEK).map(([key]) => key),
  );
}

type Countable = { type: GateProposal['type']; durationMin?: number | null };

/**
 * Sessions per week, proposals and the athlete's planned sessions together; a planned session a
 * proposal modifies counts once, as the proposal.
 */
export function weeklyCounts(
  context: GateContext,
  proposals: readonly GateProposal[],
  counts: (session: Countable) => boolean = () => true,
): Map<string, number> {
  const byWeek = new Map<string, number>();
  const add = (date: Date) => byWeek.set(weekKeyOf(date), (byWeek.get(weekKeyOf(date)) ?? 0) + 1);
  const modifiedIds = new Set(proposals.map((p) => p.sessionId).filter(Boolean));
  // A brick is one session to the athlete: its legs count once.
  const bricks = new Set<string>();
  for (const p of proposals) {
    const counted = p.brick ? bricks.has(p.brick) : false;
    if (counts(p) && !counted) {
      add(new Date(`${p.date}T00:00:00`));
    }
    if (p.brick) {
      bricks.add(p.brick);
    }
  }
  for (const s of context.existingSessions) {
    if (!modifiedIds.has(s.id) && counts(s)) {
      add(s.date);
    }
  }
  return byWeek;
}
