import { prisma } from '@sharpit/db/client';
import { dayKeyFromDate } from '@sharpit/app/lib/date/day-key';
import { planStepRaces, toPrioritizedRaces } from '@sharpit/app/lib/goals/goal-priority';
import {
  REBASE_LOOKBACK_WEEKS,
  rebaseSeason,
  type PastWeek,
} from '@sharpit/app/lib/training/periodization';
import { raceDemandsFor } from '@sharpit/app/lib/training/periodization/race-demands';
import { getActiveTrainingPlan, getGoals } from '@sharpit/server/lib/queries';
import {
  loadAthletePmcAnchor,
  loadDailyTrainingStressEntries,
} from '@sharpit/server/lib/training/pmc/pmc-server';
import { withStepDemands, withTrips } from './season-inputs';

const DAY_MS = 86_400_000;
/** Plan weeks are calendar days at UTC midnight: whole days, whatever the clock change. */
const addDays = (date: Date, count: number) => new Date(date.getTime() + count * DAY_MS);

/** The Monday of the week `today` (yyyy-MM-dd) falls in, as plan weeks store it. */
export function mondayOf(today: string): Date {
  const date = new Date(`${today}T00:00:00Z`);
  return addDays(date, -((date.getUTCDay() + 6) % 7));
}

/** The load of each full week before `monday`, oldest first, beside what the plan asked of it. */
export function pastWeeks(
  monday: Date,
  days: readonly { date: Date; load: number }[],
  weeks: readonly { weekStart: Date; targetLoad: number; isDeload: boolean }[],
  planned: readonly { date: Date; load: number }[] = [],
): PastWeek[] {
  return Array.from({ length: REBASE_LOOKBACK_WEEKS }, (_, index) => {
    const weekStart = addDays(monday, (index - REBASE_LOOKBACK_WEEKS) * 7);
    const [from, to] = [dayKeyFromDate(weekStart), dayKeyFromDate(addDays(weekStart, 7))];
    const within = (rows: typeof planned) =>
      rows
        .filter(({ date }) => dayKeyFromDate(date) >= from && dayKeyFromDate(date) < to)
        .reduce((sum, day) => sum + day.load, 0);
    const load = within(days);
    const asked = weeks.find((week) => dayKeyFromDate(week.weekStart) === from);
    return {
      weekStart,
      load,
      targetLoad: asked?.targetLoad ?? null,
      planned: within(planned),
      light: asked?.isDeload ?? false,
    };
  });
}

/**
 * Draws the season's weeks again from what was trained (ADR-226). Only the weeks from this Monday
 * on are written: the past keeps what was asked at the time. True when something changed.
 */
export async function rebaseActiveSeason(athleteId: string, today: string): Promise<boolean> {
  const plan = await getActiveTrainingPlan(athleteId);
  // Without its race a plan has no peak to climb to: it stays as it was drawn.
  if (!plan?.goalId) {
    return false;
  }
  const monday = mondayOf(today);
  const [goals, anchor, recorded, planned] = await Promise.all([
    getGoals(athleteId),
    loadAthletePmcAnchor(athleteId),
    loadDailyTrainingStressEntries(athleteId, {
      since: addDays(monday, -(REBASE_LOOKBACK_WEEKS * 7 + 1)),
    }),
    prisma.plannedSession.findMany({
      where: { athleteId, date: { gte: addDays(monday, -REBASE_LOOKBACK_WEEKS * 7), lt: monday } },
      select: { date: true, load: true, completed: true, activityId: true },
    }),
  ]);
  // Ticked by hand with no recording behind it: trained all the same. Still to come before
  // `monday`, when the week is written ahead: counted as planned.
  const now = dayKeyFromDate(new Date());
  const unrecorded = planned.filter(
    ({ date, completed, activityId }) => !activityId && (completed || dayKeyFromDate(date) >= now),
  );
  const loads = (rows: typeof planned) => rows.map(({ date, load }) => ({ date, load: load ?? 0 }));
  const days = [...recorded, ...loads(unrecorded)];
  // A silent source is not a rest: with nothing at all to read, the season is left alone.
  if (!days.some(({ load }) => load > 0)) {
    return false;
  }
  const races = toPrioritizedRaces(goals);
  const target = races.find((race) => race.id === plan.goalId);
  const rebased = rebaseSeason({
    weeks: plan.weeks.map((week) => ({
      weekStart: week.weekStart,
      weekIndex: week.weekIndex,
      phase: week.phase,
      targetLoad: week.targetLoad,
      targetHours: week.targetHours ?? 0,
      focus: week.focus ?? '',
      isDeload: week.isDeload,
    })),
    from: monday,
    past: pastWeeks(monday, days, plan.weeks, loads(planned)),
    ctl: anchor?.ctl ?? 0,
    baselineCtl: plan.baselineCtl ?? anchor?.ctl ?? 0,
    demands: raceDemandsFor(goals.find((goal) => goal.id === plan.goalId)?.raceFormat),
    stepRaces: target ? withStepDemands(planStepRaces(target, races, monday), goals) : [],
  });
  if (!rebased) {
    return false;
  }
  const weeks = await withTrips(athleteId, rebased.weeks);
  await prisma.$transaction(
    weeks.map((week) =>
      prisma.planWeek.update({
        where: { planId_weekIndex: { planId: plan.id, weekIndex: week.weekIndex } },
        data: {
          targetLoad: week.targetLoad,
          targetHours: week.targetHours,
          focus: week.focus,
          isDeload: week.isDeload,
        },
      }),
    ),
  );
  return true;
}
