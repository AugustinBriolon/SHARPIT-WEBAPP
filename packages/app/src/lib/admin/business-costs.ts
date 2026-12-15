import type { AccessTier } from '@prisma/client';
import { PRO_DAILY_BUDGET_USD } from '@sharpit/app/lib/access/ai-budget-shared';
import { aiCostUsd, type AiUsageTotals } from './ai-cost';

/**
 * What running SharpIt costs and what Pro brings in, per month, in US dollars (ADR-197). The AI is
 * the only cost that grows with athletes (`ai-cost.ts`); the rest is fixed. Every figure here is a
 * dated assumption the operator updates by hand when a bill or a price changes.
 */

/** `usd` counts in the month's costs; `soFarUsd`, when known, is what has been spent to date. */
export type MonthlyBill = { label: string; usd: number; soFarUsd?: number };

/**
 * Neon's Launch plan rates, read on neon.com 2026-12-15. The bill is the metered compute plus the
 * stored data; there is no monthly minimum. Clerk, Sentry, Langfuse and Upstash are on free tiers,
 * and bills shared with other projects (Vercel, the Apple developer account) are left out.
 */
export const NEON_USD_PER_CU_HOUR = 0.106;
export const NEON_USD_PER_GB_MONTH = 0.35;

/**
 * Neon's bill to date and for the whole billing period, so the month reads against the AI's 30 days.
 * To date: the compute used plus the stored data for the days gone. Whole period: that compute
 * carried on at the same pace (at least one day counts as elapsed, so the 1st of the month does not
 * multiply a few minutes by thirty) plus a full month of storage.
 */
export function neonBillUsd(usage: {
  computeTimeSeconds: number;
  storageBytes: number;
  elapsedDays: number;
  periodDays: number;
}): { soFarUsd: number; monthUsd: number } {
  const computeUsd = (usage.computeTimeSeconds / 3600) * NEON_USD_PER_CU_HOUR;
  const storageMonthUsd = (usage.storageBytes / 1e9) * NEON_USD_PER_GB_MONTH;
  const elapsedShare = Math.min(usage.elapsedDays / usage.periodDays, 1);
  return {
    soFarUsd: computeUsd + storageMonthUsd * elapsedShare,
    monthUsd: computeUsd * (usage.periodDays / Math.max(usage.elapsedDays, 1)) + storageMonthUsd,
  };
}

/** Pro prices on the App Store, VAT included (iOS ADR 0020). */
export const PRO_MONTHLY_PRICE_EUR: Record<string, number> = {
  'app.sharpit.pro.monthly': 12.99,
  'app.sharpit.pro.yearly': 99.99 / 12,
};

/** French VAT, which Apple keeps out of the proceeds before its commission. */
export const VAT_RATE = 0.2;
/** 30 % until Apple accepts the Small Business Program enrolment (2026-12-08), then 15 %. */
export const APPLE_COMMISSION = 0.3;
// shortcut: a fixed rate, read 2026-12-15; read it from a rates API if the figures need precision.
export const EUR_TO_USD = 1.08;

/** What Apple pays SharpIt for one month of a product, null for a product with no known price. */
export function proNetMonthlyUsd(productId: string): number | null {
  const price = PRO_MONTHLY_PRICE_EUR[productId];
  if (price === undefined) {
    return null;
  }
  return (price / (1 + VAT_RATE)) * (1 - APPLE_COMMISSION) * EUR_TO_USD;
}

export type BreakEvenInput = {
  fixedUsd: number;
  /** What one Pro athlete brings in a month, after VAT and Apple. */
  netPerProUsd: number;
  /** What one Pro athlete's AI costs a month. */
  aiPerProUsd: number;
  /** What the Free athletes' AI costs a month, all together. */
  aiFreeUsd: number;
};

/**
 * How many Pro athletes cover the fixed bills and the Free athletes' AI, each Pro paying for their
 * own AI first. Null when a Pro athlete costs more than they bring: no number of them is enough.
 */
export function proAthletesToBreakEven(input: BreakEvenInput): number | null {
  const marginPerPro = input.netPerProUsd - input.aiPerProUsd;
  if (marginPerPro <= 0) {
    return null;
  }
  return Math.ceil((input.fixedUsd + input.aiFreeUsd) / marginPerPro);
}

/**
 * Coach budgets replayed on the month's real coach calls before any is applied: what each would
 * have refused, so a ceiling is chosen on its cost to athletes, not guessed (ADR-197).
 */
export type CoachBudgetPolicy = { label: string; windowHours: number; budgetUsd: number };

export const COACH_BUDGET_POLICIES: readonly CoachBudgetPolicy[] = [
  { label: 'Actuel · 0,25 $ par 24 h', windowHours: 24, budgetUsd: PRO_DAILY_BUDGET_USD },
  { label: '0,15 $ par 24 h', windowHours: 24, budgetUsd: 0.15 },
  { label: '5 $ par 30 jours', windowHours: 30 * 24, budgetUsd: 5 },
];

/** One priced coach call of a Pro athlete. */
export type PricedCoachCall = { athleteId: string; at: Date; usd: number };

export type BudgetReplay = { label: string; blockedCalls: number; athletesBlocked: number };

/**
 * Runs the calls through a rolling budget as the coach's gate does (`ensureFreeAiBudget`): a call
 * goes through while the athlete's allowed spend over the window is under the budget, and a refused
 * call costs nothing. Spend before the first call read is unknown and counts as none.
 */
export function replayCoachBudget(
  calls: readonly PricedCoachCall[],
  policy: CoachBudgetPolicy,
): BudgetReplay {
  const windowMs = policy.windowHours * 3_600_000;
  const allowedByAthlete = new Map<string, PricedCoachCall[]>();
  const blockedAthletes = new Set<string>();
  let blockedCalls = 0;
  for (const call of [...calls].sort((a, b) => a.at.getTime() - b.at.getTime())) {
    const allowed = allowedByAthlete.get(call.athleteId) ?? [];
    const spent = sum(
      allowed.filter(({ at }) => at.getTime() > call.at.getTime() - windowMs).map(({ usd }) => usd),
    );
    if (spent >= policy.budgetUsd) {
      blockedCalls += 1;
      blockedAthletes.add(call.athleteId);
    } else {
      allowedByAthlete.set(call.athleteId, [...allowed, call]);
    }
  }
  return { label: policy.label, blockedCalls, athletesBlocked: blockedAthletes.size };
}

export type CostUsageRow = AiUsageTotals & {
  day: string;
  athleteId: string;
  tier: AccessTier;
  calls: number;
};

export type AdminCostOverview = {
  windowDays: number;
  aiTotalUsd: number;
  byFeature: { feature: string; calls: number; usd: number }[];
  byTier: { tier: AccessTier; athletes: number; withAi: number; usd: number }[];
  byDay: { day: string; usd: number }[];
  /** The dearest Pro athlete of the window, against the quota's ceiling. */
  heaviestProUsd: number | null;
  /** The mean AI cost of a Pro athlete who used it, null when none did. */
  aiPerProUsd: number | null;
  fixed: MonthlyBill[];
  fixedUsd: number;
  subscriptions: { productId: string; count: number; netMonthlyUsd: number | null }[];
  /** Pro granted by hand (the admin toggle): no revenue. */
  manualPro: number;
  /** Each Pro athlete's month: what their plan brings in against their own AI, lowest first. */
  proMargins: {
    athleteId: string;
    productId: string | null;
    netUsd: number;
    aiUsd: number;
    marginUsd: number;
  }[];
  /** The Pro athletes' coach calls of the window, and what each candidate budget would refuse. */
  coachCalls: number;
  budgetReplay: BudgetReplay[];
  revenueUsd: number;
  /** Revenue minus the fixed bills and the whole AI bill. */
  resultUsd: number;
  proToBreakEven: number | null;
};

/** The `count` days ending on `lastDay`, oldest first. */
function windowDays(lastDay: string, count: number): string[] {
  const last = Date.parse(`${lastDay}T00:00:00Z`);
  return Array.from({ length: count }, (_, index) =>
    new Date(last - (count - 1 - index) * 86_400_000).toISOString().slice(0, 10),
  );
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

function totalsBy<K>(rows: CostUsageRow[], key: (row: CostUsageRow) => K) {
  const totals = new Map<K, { calls: number; usd: number; athletes: Set<string> }>();
  for (const row of rows) {
    const entry = totals.get(key(row)) ?? { calls: 0, usd: 0, athletes: new Set<string>() };
    entry.calls += row.calls;
    entry.usd += aiCostUsd(row);
    entry.athletes.add(row.athleteId);
    totals.set(key(row), entry);
  }
  return totals;
}

/**
 * A Pro athlete's plan net of VAT and Apple against their AI; one granted by hand brings nothing.
 * An athlete with two live subscriptions counts the better one.
 */
function proMargins(
  usage: CostUsageRow[],
  paid: { athleteId: string; productId: string }[],
): AdminCostOverview['proMargins'] {
  const proAthletes = new Set(
    usage.filter(({ tier }) => tier === 'PRO').map(({ athleteId }) => athleteId),
  );
  for (const { athleteId } of paid) {
    proAthletes.add(athleteId);
  }
  return [...proAthletes]
    .map((athleteId) => {
      const plans = paid
        .filter((subscription) => subscription.athleteId === athleteId)
        .map(({ productId }) => ({ productId, netUsd: proNetMonthlyUsd(productId) ?? 0 }))
        .sort((a, b) => b.netUsd - a.netUsd);
      const aiUsd = sum(usage.filter((row) => row.athleteId === athleteId).map(aiCostUsd));
      const netUsd = plans[0]?.netUsd ?? 0;
      return {
        athleteId,
        productId: plans[0]?.productId ?? null,
        netUsd,
        aiUsd,
        marginUsd: netUsd - aiUsd,
      };
    })
    .sort((a, b) => a.marginUsd - b.marginUsd);
}

/** Every athlete's AI over the window, the bills and the subscriptions, read as one month. */
export function buildCostOverview(input: {
  windowDays: number;
  /** The window's last day (UTC, YYYY-MM-DD): every day up to it gets a bar, spent or not. */
  lastDay: string;
  usage: CostUsageRow[];
  athletesByTier: Record<AccessTier, number>;
  activeSubscriptions: {
    athleteId: string;
    productId: string;
    source: 'apple' | 'stripe' | 'manual';
  }[];
  proCoachCalls: readonly PricedCoachCall[];
  /** Bills read live from their provider; one that could not be read is absent, never guessed. */
  bills: readonly MonthlyBill[];
}): AdminCostOverview {
  const perAthlete = totalsBy(input.usage, (row) => `${row.tier}:${row.athleteId}`);
  const proCosts = [...perAthlete]
    .filter(([key]) => key.startsWith('PRO:'))
    .map(([, total]) => total.usd);
  const byTier = totalsBy(input.usage, (row) => row.tier);
  const byDay = totalsBy(input.usage, (row) => row.day);
  const aiFreeUsd = byTier.get('FREE')?.usd ?? 0;
  const aiTotalUsd = sum(input.usage.map(aiCostUsd));
  const aiPerProUsd = proCosts.length === 0 ? null : sum(proCosts) / proCosts.length;

  const paid = input.activeSubscriptions.filter(({ source }) => source !== 'manual');
  const subscriptions = [...new Set(paid.map(({ productId }) => productId))]
    .sort()
    .map((productId) => ({
      productId,
      count: paid.filter((subscription) => subscription.productId === productId).length,
      netMonthlyUsd: proNetMonthlyUsd(productId),
    }));
  const revenueUsd = sum(
    subscriptions.map(({ count, netMonthlyUsd }) => count * (netMonthlyUsd ?? 0)),
  );
  const fixedUsd = sum(input.bills.map(({ usd }) => usd));

  return {
    windowDays: input.windowDays,
    aiTotalUsd,
    byFeature: [...totalsBy(input.usage, (row) => row.feature)]
      .map(([feature, total]) => ({ feature, calls: total.calls, usd: total.usd }))
      .sort((a, b) => b.usd - a.usd),
    byTier: (['FREE', 'PRO'] as const).map((tier) => ({
      tier,
      athletes: input.athletesByTier[tier] ?? 0,
      withAi: byTier.get(tier)?.athletes.size ?? 0,
      usd: byTier.get(tier)?.usd ?? 0,
    })),
    byDay: windowDays(input.lastDay, input.windowDays).map((day) => ({
      day,
      usd: byDay.get(day)?.usd ?? 0,
    })),
    heaviestProUsd: proCosts.length === 0 ? null : Math.max(...proCosts),
    aiPerProUsd,
    fixed: [...input.bills],
    fixedUsd,
    subscriptions,
    manualPro: input.activeSubscriptions.length - paid.length,
    proMargins: proMargins(input.usage, paid),
    coachCalls: input.proCoachCalls.length,
    budgetReplay: COACH_BUDGET_POLICIES.map((policy) =>
      replayCoachBudget(input.proCoachCalls, policy),
    ),
    revenueUsd,
    resultUsd: revenueUsd - fixedUsd - aiTotalUsd,
    proToBreakEven: proAthletesToBreakEven({
      fixedUsd,
      // The monthly plan is the price a new athlete sees first.
      netPerProUsd: proNetMonthlyUsd('app.sharpit.pro.monthly') ?? 0,
      aiPerProUsd: aiPerProUsd ?? 0,
      aiFreeUsd,
    }),
  };
}
