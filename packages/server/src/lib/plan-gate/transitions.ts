import {
  effectivePriority,
  toPrioritizedRaces,
  type PrioritizedRace,
} from '@sharpit/app/lib/goals/goal-priority';
import { raceDayKey } from '@sharpit/app/lib/goals/race-moment';
import { raceOf } from '@sharpit/app/lib/goals/race-of-goal';
import type { ActivityStatusStore } from '@sharpit/app/lib/health/activity-status';
import {
  shiftDay,
  TRANSITION_LOOKBACK_DAYS,
  windowsAfterIllness,
  windowsAfterRace,
  type TransitionWindow,
} from '@sharpit/app/lib/plan-gate/transition';
import type { ActivityStatusDay } from '@sharpit/server/lib/health/activity-status-days';
import type { getGoals } from '@sharpit/server/lib/queries';

type Goals = Awaited<ReturnType<typeof getGoals>>;

/**
 * Every race of the athlete that can still weigh on a day from `from` on. A race already run, or
 * ticked as done, is read like the others: the coach's list of races ahead drops it, and the day
 * after a full distance then looked like any Monday (ADR-250).
 */
export function raceWindows(goals: Goals, from: string): TransitionWindow[] {
  const races: PrioritizedRace[] = toPrioritizedRaces(
    goals.map((goal) => ({ ...goal, achieved: false })),
  );
  return goals.flatMap((goal) => {
    const race = races.find(({ id }) => id === goal.id);
    const date = race && raceDayKey(race.date);
    return race && date && date >= shiftDay(from, -TRANSITION_LOOKBACK_DAYS)
      ? windowsAfterRace({ ...raceOf(goal), date, priority: effectivePriority(race, races) })
      : [];
  });
}

/** The days ill: those lived, and those still ahead when the athlete gave an end date. */
export function illDaysOf(
  lived: readonly ActivityStatusDay[],
  now: Pick<ActivityStatusStore, 'status' | 'retention'>,
  today: string,
): string[] {
  const days = lived.filter(({ status }) => status === 'sick').map(({ day }) => day);
  if (now.status === 'sick' && now.retention.kind === 'until_date') {
    for (let day = today; day <= now.retention.untilDate; day = shiftDay(day, 1)) {
      days.push(day);
    }
  }
  return days;
}

export function transitionsOf(input: {
  goals: Goals;
  lived: readonly ActivityStatusDay[];
  status: Pick<ActivityStatusStore, 'status' | 'retention'>;
  today: string;
}): TransitionWindow[] {
  const { goals, lived, status, today } = input;
  return [
    ...raceWindows(goals, today),
    ...windowsAfterIllness(illDaysOf(lived, status, today)),
  ].filter((window) => window.to >= shiftDay(today, -7));
}

/**
 * The race whose recovery ended yesterday, when the athlete has no other ahead: the day to ask what
 * comes next. Null every other day, so a daily pass asks once.
 */
export function raceRecoveredFrom(goals: Goals, today: string): { goalId: string } | null {
  const dated = goals.filter((goal) => goal.kind === 'RACE' && goal.targetDate);
  if (dated.some((goal) => !goal.achieved && raceDayKey(goal.targetDate!) >= today)) {
    return null;
  }
  const ends = raceWindows(goals, today).map(({ to }) => to);
  if (ends.length === 0 || ends.sort().at(-1) !== shiftDay(today, -1)) {
    return null;
  }
  const [last] = [...dated].sort((a, b) =>
    raceDayKey(b.targetDate!).localeCompare(raceDayKey(a.targetDate!)),
  );
  return last ? { goalId: last.id } : null;
}
