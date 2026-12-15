import type { AccessTier } from '@prisma/client';
import { prisma } from '@sharpit/db/client';
import { trainingDayIdForNow } from '@sharpit/core/training/training-day';
import {
  adherenceWindowEnd,
  computePlanAdherence,
  type PlanAdherence,
} from '@sharpit/app/lib/admin/plan-adherence';
import { aiCostUsd, athleteAiCost, type AthleteAiCost } from '@sharpit/app/lib/admin/ai-cost';
import {
  buildCostOverview,
  type AdminCostOverview,
  type CostUsageRow,
} from '@sharpit/app/lib/admin/business-costs';
import {
  AI_REFERRAL_WINDOW_DAYS,
  summarizeAiReferrals,
  type AdminAiReferrals,
} from '@sharpit/app/lib/admin/ai-referrals';
import { isAiReferralSource } from '@sharpit/app/lib/seo/ai-referrals';
import { loadNeonBill } from './neon-bill';

export type AdminAthleteRow = {
  id: string;
  clerkUserId: string;
  tier: AccessTier;
  createdAt: Date;
};

export async function listAthletesForAdmin(): Promise<AdminAthleteRow[]> {
  return prisma.athleteProfile.findMany({
    select: { id: true, clerkUserId: true, tier: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  });
}

const dayKey = (date: Date) => date.toISOString().slice(0, 10);

/**
 * Each athlete's week 1–4 plan adherence (ADR-102): the first planned day per athlete, then
 * the sessions of the 28 days from it — two queries whatever the number of athletes.
 */
export async function loadPlanAdherence(): Promise<Map<string, PlanAdherence>> {
  const firsts = await prisma.plannedSession.groupBy({
    by: ['athleteId'],
    _min: { date: true },
  });
  const windows = firsts.flatMap(({ athleteId, _min }) =>
    _min.date
      ? [
          {
            athleteId,
            from: _min.date,
            to: new Date(`${adherenceWindowEnd(dayKey(_min.date))}T00:00:00Z`),
          },
        ]
      : [],
  );
  if (windows.length === 0) {
    return new Map();
  }

  const sessions = await prisma.plannedSession.findMany({
    where: {
      OR: windows.map(({ athleteId, from, to }) => ({ athleteId, date: { gte: from, lt: to } })),
    },
    select: {
      athleteId: true,
      date: true,
      completed: true,
      activityId: true,
      isKey: true,
      brickGroupId: true,
    },
  });
  const today = trainingDayIdForNow();
  const byAthlete = new Map<string, typeof sessions>();
  for (const session of sessions) {
    byAthlete.set(session.athleteId, [...(byAthlete.get(session.athleteId) ?? []), session]);
  }
  return new Map(
    [...byAthlete].map(([athleteId, list]) => [
      athleteId,
      computePlanAdherence(
        list.map((session) => ({
          date: dayKey(session.date),
          done: session.completed || session.activityId !== null,
          isKey: session.isKey,
          brickGroupId: session.brickGroupId,
        })),
        today,
      ),
    ]),
  );
}

/** The window the AI cost is read over: a month, set against a monthly price. */
export const AI_COST_WINDOW_DAYS = 30;

/** Each athlete's AI cost over the last 30 days (ADR-104), summed per model and feature in SQL. */
export async function loadAiCost(now = new Date()): Promise<Map<string, AthleteAiCost>> {
  const since = new Date(now.getTime() - AI_COST_WINDOW_DAYS * 86_400_000);
  const groups = await prisma.aiUsageEvent.groupBy({
    by: ['athleteId', 'model', 'feature'],
    where: { createdAt: { gte: since } },
    _sum: { inputTokens: true, outputTokens: true, cacheReadTokens: true },
  });
  const byAthlete = new Map<string, typeof groups>();
  for (const group of groups) {
    byAthlete.set(group.athleteId, [...(byAthlete.get(group.athleteId) ?? []), group]);
  }
  return new Map(
    [...byAthlete].map(([athleteId, list]) => [
      athleteId,
      athleteAiCost(
        list.map((group) => ({
          model: group.model,
          feature: group.feature,
          inputTokens: group._sum.inputTokens ?? 0,
          outputTokens: group._sum.outputTokens ?? 0,
          cacheReadTokens: group._sum.cacheReadTokens ?? 0,
        })),
      ),
    ]),
  );
}

type UsageDayRow = {
  day: string;
  athleteId: string;
  model: string | null;
  feature: string;
  calls: bigint;
  inputTokens: bigint;
  outputTokens: bigint;
  cacheReadTokens: bigint;
};

/** The month's AI per day, athlete, model and feature, the tiers and the live subscriptions. */
export async function loadCostOverview(now = new Date()): Promise<AdminCostOverview> {
  const since = new Date(now.getTime() - AI_COST_WINDOW_DAYS * 86_400_000);
  const [usage, athletes, subscriptions, coachCalls, neonBill] = await Promise.all([
    prisma.$queryRaw<UsageDayRow[]>`
      SELECT to_char("createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day, "athleteId", model, feature,
        count(*) AS calls,
        coalesce(sum("inputTokens"), 0) AS "inputTokens",
        coalesce(sum("outputTokens"), 0) AS "outputTokens",
        coalesce(sum("cacheReadTokens"), 0) AS "cacheReadTokens"
      FROM "AiUsageEvent"
      WHERE "createdAt" >= ${since}
      GROUP BY 1, 2, 3, 4`,
    prisma.athleteProfile.findMany({ select: { id: true, tier: true } }),
    prisma.subscription.findMany({
      where: {
        status: { in: ['active', 'grace_period'] },
        // Sandbox purchases are App Review's and TestFlight's, never revenue.
        OR: [{ environment: null }, { environment: 'Production' }],
      },
      select: { athleteId: true, productId: true, source: true },
    }),
    prisma.aiUsageEvent.findMany({
      where: { feature: 'coach', createdAt: { gte: since }, athlete: { tier: 'PRO' } },
      select: {
        athleteId: true,
        createdAt: true,
        model: true,
        inputTokens: true,
        outputTokens: true,
        cacheReadTokens: true,
      },
    }),
    loadNeonBill(),
  ]);
  const tierOf = new Map(athletes.map(({ id, tier }) => [id, tier]));
  return buildCostOverview({
    bills: neonBill ? [neonBill] : [],
    windowDays: AI_COST_WINDOW_DAYS,
    lastDay: dayKey(now),
    usage: usage.map((row): CostUsageRow => ({
      day: row.day,
      athleteId: row.athleteId,
      tier: tierOf.get(row.athleteId) ?? 'FREE',
      model: row.model,
      feature: row.feature,
      calls: Number(row.calls),
      inputTokens: Number(row.inputTokens),
      outputTokens: Number(row.outputTokens),
      cacheReadTokens: Number(row.cacheReadTokens),
    })),
    athletesByTier: {
      FREE: athletes.filter(({ tier }) => tier === 'FREE').length,
      PRO: athletes.filter(({ tier }) => tier === 'PRO').length,
    },
    activeSubscriptions: subscriptions,
    proCoachCalls: coachCalls.map((call) => ({
      athleteId: call.athleteId,
      at: call.createdAt,
      usd: aiCostUsd({
        model: call.model,
        feature: 'coach',
        inputTokens: call.inputTokens ?? 0,
        outputTokens: call.outputTokens ?? 0,
        cacheReadTokens: call.cacheReadTokens ?? 0,
      }),
    })),
  });
}

/**
 * The /admin toggle. Goes through a `manual` entitlement so the tier stays derived from
 * subscriptions (ADR-044): an Apple renewal can no longer undo it, nor it an Apple one.
 */
export async function setAthleteTier(athleteId: string, tier: AccessTier) {
  const { setManualTier } = await import('@sharpit/server/lib/billing/subscription-store');
  return setManualTier(athleteId, tier);
}

/** The visits AI assistants sent to sharpit.app over the window, per assistant and page (ADR-195). */
export async function loadAiReferrals(now = new Date()): Promise<AdminAiReferrals> {
  const since = new Date(now.getTime() - AI_REFERRAL_WINDOW_DAYS * 86_400_000);
  const rows = await prisma.aiReferralVisit.findMany({
    where: { day: { gte: since } },
    select: { source: true, path: true, visits: true },
  });
  return summarizeAiReferrals(
    rows.flatMap((row) => (isAiReferralSource(row.source) ? [{ ...row, source: row.source }] : [])),
  );
}
