import type { GateContext } from '@sharpit/app/lib/plan-gate/types';
import { shiftDay, transitionOn } from '@sharpit/app/lib/plan-gate/transition';
import { dayKeyOf } from '@sharpit/server/lib/plan-gate/week-key';

/** The load of the weeks before one, read by the week engine and by what decides a return. */

function shifted(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function stressBetween(gate: GateContext, from: Date, to: Date) {
  const [low, high] = [from.getTime(), to.getTime()];
  return gate.dailyTrainingStress.filter((entry) => {
    const time = entry.date.getTime();
    return time >= low && time < high;
  });
}

/** Load of the six weeks before this one, oldest first; what is planned before it counts as done. */
export function recentWeeks(gate: GateContext, start: Date): number[] {
  const known = dayKeyOf(gate.now);
  return [6, 5, 4, 3, 2, 1].map((ago) => {
    const [from, to] = [shifted(start, -7 * ago), shifted(start, -7 * (ago - 1))];
    const done = stressBetween(gate, from, to).reduce((sum, entry) => sum + (entry.load ?? 0), 0);
    const ahead = gate.existingSessions
      .filter(
        ({ date, completed }) => date >= from && date < to && !completed && dayKeyOf(date) >= known,
      )
      .reduce((sum, session) => sum + (session.load ?? 0), 0);
    return done + ahead;
  });
}

/** The load the athlete holds: the second heaviest of the six, so one big week does not set it. */
export function heldOf(weeks: readonly number[]): number {
  return [...weeks].sort((a, b) => b - a)[1] ?? 0;
}

/** Under this share of the load held, a week was missed (ADR-226 reads the season the same way). */
const MISSED_SHARE = 0.5;
/** Trained near what was asked, a light week is no absence. */
const AS_ASKED = 0.75;
/** Too little a load to speak of missing one: a beginner's weeks vary by more than half. */
const HELD_FROM = 100;
/** The first week back, against the load held (`knowledge/`: 60 to 70 % of it). */
export const RETURN_SHARE = 0.7;
/** A recovery this long is followed by a week back, not by a full one. */
const LONG_RECOVERY_DAYS = 7;

/**
 * Whether the week starting at `start` is a first week back (ADR-250): the one before was missed,
 * and nothing had asked for it to be light, or a long recovery has just ended.
 */
export function isFirstWeekBack(gate: GateContext, start: Date): boolean {
  const weeks = recentWeeks(gate, start);
  const held = heldOf(weeks);
  if (held < HELD_FROM) {
    return false;
  }
  const day = dayKeyOf(start);
  if (endsLongRecovery(gate, day)) {
    return true;
  }
  const last = weeks.at(-1)!;
  if (last >= held * MISSED_SHARE) {
    return false;
  }
  const from = shifted(start, -7);
  const asked = gate.planWeeks.find(({ weekStart }) => dayKeyOf(weekStart) === dayKeyOf(from));
  const planned = gate.existingSessions
    .filter(({ date }) => date >= from && date < start)
    .reduce((sum, session) => sum + (session.load ?? 0), 0);
  const expected = planned || asked?.targetLoad || held;
  return last < expected * AS_ASKED;
}

/** A long recovery that ended in the last seven days, with `day` clear of it. */
function endsLongRecovery(gate: GateContext, day: string): boolean {
  const windows = gate.transitions;
  if (!windows?.length || transitionOn(windows, day)) {
    return false;
  }
  const recovering = Array.from({ length: 28 }, (_, i) => i + 1).filter((ago) =>
    transitionOn(windows, shiftDay(day, -ago)),
  );
  return recovering.length >= LONG_RECOVERY_DAYS && recovering[0]! <= 7;
}
