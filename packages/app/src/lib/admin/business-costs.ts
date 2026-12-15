import type { AccessTier } from '@prisma/client';
import { aiCostUsd, type AiUsageTotals } from './ai-cost';

/**
 * What running SharpIt costs and what Pro brings in, per month, in US dollars (ADR-197). The AI is
 * the only cost that grows with athletes (`ai-cost.ts`); the rest is fixed. Every figure here is a
 * dated assumption the operator updates by hand when a bill or a price changes.
 */

/** Fixed monthly bills, read 2026-12-15. Clerk, Sentry, Langfuse and Upstash are on free tiers. */
export const FIXED_MONTHLY_COSTS_USD: readonly { label: string; usd: number }[] = [
  { label: 'Vercel Pro', usd: 20 },
  { label: 'Neon (calcul)', usd: 3 },
  { label: 'Apple Developer Program', usd: 99 / 12 },
];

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

export function fixedMonthlyUsd(): number {
  return FIXED_MONTHLY_COSTS_USD.reduce((sum, cost) => sum + cost.usd, 0);
}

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
  fixed: { label: string; usd: number }[];
  fixedUsd: number;
  subscriptions: { productId: string; count: number; netMonthlyUsd: number | null }[];
  /** Pro granted by hand (the admin toggle): no revenue. */
  manualPro: number;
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

/** Every athlete's AI over the window, the bills and the subscriptions, read as one month. */
export function buildCostOverview(input: {
  windowDays: number;
  /** The window's last day (UTC, YYYY-MM-DD): every day up to it gets a bar, spent or not. */
  lastDay: string;
  usage: CostUsageRow[];
  athletesByTier: Record<AccessTier, number>;
  activeSubscriptions: { productId: string; source: 'apple' | 'stripe' | 'manual' }[];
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
  const fixedUsd = fixedMonthlyUsd();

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
    fixed: [...FIXED_MONTHLY_COSTS_USD],
    fixedUsd,
    subscriptions,
    manualPro: input.activeSubscriptions.length - paid.length,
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
