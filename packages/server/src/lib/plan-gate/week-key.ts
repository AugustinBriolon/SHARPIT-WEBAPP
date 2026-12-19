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

const pad = (value: number) => String(value).padStart(2, '0');

/** The local calendar day, yyyy-MM-dd. */
export function dayKeyOf(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const weekKeys = new Map<number, string>();

/** The Monday of the local week holding `date`, yyyy-MM-dd; each instant is worked out once. */
export function weekKeyOf(date: Date): string {
  const time = date.getTime();
  const known = weekKeys.get(time);
  if (known !== undefined) {
    return known;
  }
  if (weekKeys.size >= 50_000) {
    weekKeys.clear();
  }
  const back = (date.getDay() + 6) % 7;
  const key = dayKeyOf(new Date(date.getFullYear(), date.getMonth(), date.getDate() - back));
  weekKeys.set(time, key);
  return key;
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
  for (const p of proposals) {
    if (counts(p)) {
      add(new Date(`${p.date}T00:00:00`));
    }
  }
  for (const s of context.existingSessions) {
    if (!modifiedIds.has(s.id) && counts(s)) {
      add(s.date);
    }
  }
  return byWeek;
}
