import { describe, expect, it } from 'vitest';
import {
  buildCostOverview,
  fixedMonthlyUsd,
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

describe('fixedMonthlyUsd', () => {
  it('adds the monthly bills', () => {
    expect(fixedMonthlyUsd()).toBeCloseTo(31.25, 2);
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
      { productId: 'app.sharpit.pro.monthly', source: 'apple' },
      { productId: 'app.sharpit.pro.yearly', source: 'apple' },
      { productId: 'manual', source: 'manual' },
    ],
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
    expect(overview.resultUsd).toBeCloseTo(overview.revenueUsd - 31.25 - 2, 6);
    expect(overview.proToBreakEven).toBe(Math.ceil((31.25 + 0.5) / (8.18 - 0.75)));
  });
});
