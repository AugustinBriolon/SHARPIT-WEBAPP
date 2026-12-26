import { addTrainingDays } from '@sharpit/core/training/training-day';
import { estimateActivityLoad } from '@sharpit/app/lib/training/load/activity-load';
import { visibleActivityWhere } from '@sharpit/app/lib/query/activity-include';
import { dayKeyFromDate } from '@sharpit/app/lib/date/day-key';
import { prisma } from '@sharpit/db/client';
import { sessionIdentityOf } from '@sharpit/server/lib/observation/activity-to-session';
import { loadCoreLoads } from '@sharpit/server/lib/training/load/core-loads';
import { loadDailyTrainingStressEntries } from '@sharpit/server/lib/training/pmc/pmc-server';
import type { OffPlan, OffPlanEffort } from './off-plan';

const USUAL_DAYS = 28;

export type LoadedOffPlan = OffPlan & {
  /** When the last of today's arrived: what a proposal made before it did not know. */
  lastArrivedAt: Date | null;
};

/** What was done today and yesterday beside the plan: recorded, and counted for no planned session. */
export async function loadOffPlan(
  athleteId: string,
  trainingDayId: string,
): Promise<LoadedOffPlan | null> {
  const yesterday = addTrainingDays(trainingDayId, -1);
  // An activity's date is the athlete's own clock written as UTC.
  const activities = await prisma.activity.findMany({
    where: {
      athleteId,
      ...visibleActivityWhere,
      plannedSession: { is: null },
      date: {
        gte: new Date(`${yesterday}T00:00:00Z`),
        lt: new Date(`${addTrainingDays(trainingDayId, 1)}T00:00:00Z`),
      },
    },
    select: {
      id: true,
      type: true,
      sport: true,
      date: true,
      duration: true,
      load: true,
      garminId: true,
      stravaId: true,
      createdAt: true,
      bikeMetrics: { select: { tss: true } },
    },
    orderBy: { date: 'asc' },
  });
  if (activities.length === 0) {
    return null;
  }
  const [loads, stress] = await Promise.all([
    loadCoreLoads(athleteId, [yesterday, trainingDayId]),
    loadDailyTrainingStressEntries(athleteId, {
      since: new Date(`${addTrainingDays(trainingDayId, -USUAL_DAYS)}T00:00:00Z`),
    }),
  ]);
  const effortOf = (activity: (typeof activities)[number]): OffPlanEffort => ({
    type: activity.type,
    sport: activity.sport,
    minutes: (activity.duration ?? 0) / 60,
    load: loads.get(sessionIdentityOf(activity).externalId) ?? estimateActivityLoad(activity),
  });
  const on = (day: string) => activities.filter(({ date }) => dayKeyFromDate(date) === day);
  const trained = stress.filter(
    ({ date, load }) => load > 0 && dayKeyFromDate(date) < trainingDayId,
  );
  const today = on(trainingDayId);
  return {
    today: today.map(effortOf),
    yesterday: on(yesterday).map(effortOf),
    usualDay:
      trained.length > 0 ? trained.reduce((sum, { load }) => sum + load, 0) / trained.length : 0,
    lastArrivedAt: today.reduce<Date | null>(
      (last, { createdAt }) => (!last || createdAt > last ? createdAt : last),
      null,
    ),
  };
}
