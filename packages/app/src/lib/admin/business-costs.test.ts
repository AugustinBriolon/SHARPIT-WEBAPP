import { describe, expect, it } from 'vitest';
import {
  buildCostOverview,
  neonBillUsd,
  replayCoachBudget,
  proAthletesToBreakEven,
  proNetMonthlyUsd,
} from './business-costs';

describe('proNetMonthlyUsd', () => {
  it('takes the VAT and Apple out of the monthly price', () => {
    // 12.99 € / 1.2 × 0.7 × 1.08
    expect(proNetMonthlyUsd('app.sharpit.pro.monthly')).toBeCloseTo(8.18, 2);
  });

  it('spreads the yearly price over twelve months', () => {
    expect(proNetMonthlyUsd('app.sharpit.pro.yearly')).toBeCloseTo(5.25, 2);
  });

  it('knows no price for an unknown product', () => {
    expect(proNetMonthlyUsd('app.sharpit.other')).toBeNull();
  });
});

describe('proAthletesToBreakEven', () => {
  it('counts the Pro athletes whose margin covers the bills and the Free AI', () => {
    expect(
      proAthletesToBreakEven({ fixedUsd: 31, netPerProUsd: 8, aiPerProUsd: 3, aiFreeUsd: 4 }),
    ).toBe(7);
  });

  it('has no answer when a Pro athlete costs more than they bring', () => {
    expect(
      proAthletesToBreakEven({ fixedUsd: 31, netPerProUsd: 8, aiPerProUsd: 9, aiFreeUsd: 0 }),
    ).toBeNull();
  });
});

describe('neonBillUsd', () => {
  it('gives the spend to date and the whole period at the same pace', () => {
    // 10 CU-hours in 15 of 30 days (1.06 $), 2 GB (0.70 $ a month)
    const bill = neonBillUsd({
      computeTimeSeconds: 36_000,
      storageBytes: 2e9,
      elapsedDays: 15,
      periodDays: 30,
    });
    expect(bill.soFarUsd).toBeCloseTo(1.06 + 0.35, 6);
    expect(bill.monthUsd).toBeCloseTo(2.12 + 0.7, 6);
  });
  it('counts at least one day elapsed on the first day of the period', () => {
    const bill = neonBillUsd({
      computeTimeSeconds: 360,
      storageBytes: 0,
      elapsedDays: 0.01,
      periodDays: 31,
    });
    expect(bill.monthUsd).toBeCloseTo(0.1 * 31 * 0.106, 6);
  });
});

describe('buildCostOverview', () => {
  const row = (athleteId: string, tier: 'FREE' | 'PRO', feature: string, day: string) => ({
    day,
    athleteId,
    tier,
    feature,
    calls: 2,
    model: 'google/gemini-3-flash',
    // 1 000 000 input tokens at 0.5 µ$ = 0.50 $
    inputTokens: 1_000_000,
    outputTokens: 0,
    cacheReadTokens: 0,
  });

  const overview = buildCostOverview({
    windowDays: 30,
    lastDay: '2026-12-15',
    usage: [
      row('pro-1', 'PRO', 'coach', '2026-12-01'),
      row('pro-1', 'PRO', 'analysis', '2026-12-02'),
      row('pro-2', 'PRO', 'coach', '2026-12-02'),
      row('free-1', 'FREE', 'briefing', '2026-12-01'),
    ],
    athletesByTier: { FREE: 5, PRO: 3 },
    activeSubscriptions: [
      { athleteId: 'pro-1', productId: 'app.sharpit.pro.monthly', source: 'apple' },
      { athleteId: 'pro-3', productId: 'app.sharpit.pro.yearly', source: 'apple' },
      { athleteId: 'pro-2', productId: 'manual', source: 'manual' },
    ],
    proCoachCalls: [],
    bills: [{ label: 'Neon', usd: 3 }],
  });

  it('splits the AI bill by feature, tier and day', () => {
    expect(overview.aiTotalUsd).toBeCloseTo(2, 6);
    expect(overview.byFeature[0]).toEqual({ feature: 'coach', calls: 4, usd: 1 });
    expect(overview.byTier).toEqual([
      { tier: 'FREE', athletes: 5, withAi: 1, usd: 0.5 },
      { tier: 'PRO', athletes: 3, withAi: 2, usd: 1.5 },
    ]);
    // Every day of the window has its bar, the quiet ones at zero.
    expect(overview.byDay).toHaveLength(30);
    expect(overview.byDay[0]?.day).toBe('2026-11-16');
    expect(overview.byDay.at(-1)).toEqual({ day: '2026-12-15', usd: 0 });
    expect(overview.byDay.find(({ day }) => day === '2026-12-02')?.usd).toBeCloseTo(1, 6);
  });

  it('averages a Pro athlete over those who used the AI and names the dearest', () => {
    expect(overview.aiPerProUsd).toBeCloseTo(0.75, 6);
    expect(overview.heaviestProUsd).toBeCloseTo(1, 6);
  });

  it('counts paid subscriptions as revenue and a hand-granted Pro as none', () => {
    expect(overview.subscriptions.map(({ count }) => count)).toEqual([1, 1]);
    expect(overview.manualPro).toBe(1);
    expect(overview.revenueUsd).toBeCloseTo(8.18 + 5.25, 1);
    expect(overview.resultUsd).toBeCloseTo(overview.revenueUsd - 3 - 2, 6);
    expect(overview.proToBreakEven).toBe(Math.ceil((3 + 0.5) / (8.18 - 0.75)));
  });
  it("sets each Pro athlete's plan against their own AI, a hand-granted Pro bringing nothing", () => {
    expect(overview.proMargins.map(({ athleteId }) => athleteId)).toEqual([
      'pro-2',
      'pro-3',
      'pro-1',
    ]);
    expect(overview.proMargins[0]).toMatchObject({ productId: null, netUsd: 0, aiUsd: 0.5 });
    expect(
      overview.proMargins.find(({ athleteId }) => athleteId === 'pro-1')?.marginUsd,
    ).toBeCloseTo(8.18 - 1, 1);
  });
});

describe('replayCoachBudget', () => {
  const at = (hours: number) => new Date(Date.UTC(2026, 11, 1) + hours * 3_600_000);
  const call = (athleteId: string, hours: number, usd = 0.1) => ({ athleteId, at: at(hours), usd });

  it('refuses a call once the allowed spend of the window reaches the budget', () => {
    const calls = [call('a', 0), call('a', 1), call('a', 2), call('a', 3)];
    expect(replayCoachBudget(calls, { label: 'x', windowHours: 24, budgetUsd: 0.25 })).toEqual({
      label: 'x',
      blockedCalls: 1,
      athletesBlocked: 1,
    });
  });

  it('lets the window slide, and a refused call costs nothing', () => {
    // Three calls at 0 h fill the day; the one at 25 h finds the window empty again.
    const calls = [call('a', 0), call('a', 0.1), call('a', 0.2), call('a', 0.3), call('a', 25)];
    expect(
      replayCoachBudget(calls, { label: 'x', windowHours: 24, budgetUsd: 0.25 }).blockedCalls,
    ).toBe(1);
  });

  it('keeps each athlete to their own budget', () => {
    const calls = [call('a', 0, 0.3), call('a', 1), call('b', 1), call('b', 2)];
    expect(
      replayCoachBudget(calls, { label: 'x', windowHours: 24, budgetUsd: 0.25 }),
    ).toMatchObject({
      blockedCalls: 1,
      athletesBlocked: 1,
    });
  });
});
