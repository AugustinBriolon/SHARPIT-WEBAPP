import { describe, expect, it } from 'vitest';
import {
  arrangements,
  COST,
  MAX_ARRANGEMENTS,
  weekCost,
  type ScoredSession,
  type WeekWish,
} from './week-search';
import { drawAthlete } from './week-athletes.fixtures';
import { measureWeeks } from './week-bench';
import { buildWeek } from './week-engine';

const session = (offset: number, more: Partial<ScoredSession> = {}): ScoredSession => ({
  offset,
  type: 'RUN',
  role: 'easy',
  isHard: false,
  minutes: 60,
  load: 50,
  focus: null,
  isTimed: true,
  ...more,
});
const hard = (offset: number) => session(offset, { role: 'quality', isHard: true });
const wish = (more: Partial<WeekWish> = {}): WeekWish => ({
  days: 7,
  targetLoad: 0,
  hard: 0,
  rhythm: 7,
  raceShare: {},
  raceSports: [],
  longGoal: () => null,
  kept: () => 1,
  suits: () => true,
  named: [],
  lastLong: null,
  hardGap: 2,
  busy: [],
  hardAround: [],
  inPlace: new Set(),
  ...more,
});

describe('the weeks compared', () => {
  const space = { open: [0, 1, 2, 3, 4, 5, 6], long: [5, 6], sizes: [4, 5], turns: 2 };

  it('compares over a hundred for an athlete free all week, and stops at its bound', () => {
    const ways = arrangements(space);
    expect(ways.length).toBeGreaterThan(100);
    expect(ways.length).toBeLessThanOrEqual(MAX_ARRANGEMENTS);
    expect(arrangements(space)).toEqual(ways);
  });

  it('keeps the long session on a day that can hold it, or has none', () => {
    for (const { days, long } of arrangements(space)) {
      expect(long === null ? !days.some((d) => d >= 5) : days.includes(long) && long >= 5).toBe(
        true,
      );
    }
  });
});

describe('what a week leaves to be desired', () => {
  it('is nothing for a week with no fault', () => {
    expect(weekCost([hard(1), hard(4)], wish({ hard: 2, targetLoad: 100 }))).toBe(0);
  });

  it('counts two hard days side by side, and one beside a hard day already planned', () => {
    expect(weekCost([hard(1), hard(2)], wish())).toBe(COST.hardTooClose);
    expect(weekCost([hard(1)], wish({ hardAround: [0] }))).toBe(COST.hardTooClose);
  });

  it('counts a race sport left out, a day rarely kept and hours left empty', () => {
    const run = [session(1)];
    expect(weekCost(run, wish({ raceSports: ['BIKE'] }))).toBe(COST.raceSportMissing);
    expect(weekCost(run, wish({ kept: () => 0 }))).toBeCloseTo(COST.unlikelyDay * 0.7);
    expect(weekCost(run, wish({ named: [3] }))).toBe(COST.emptyHours);
  });

  it('leaves a session where it is unless moving it is worth it', () => {
    expect(weekCost([session(1)], wish({ inPlace: new Set(['RUN:2']) }))).toBe(COST.moved);
  });
});

/**
 * Four hundred athletes with a life, judged on figures the score does not hold. In brackets, what
 * the engine did of the same athletes when it wrote one week and kept it.
 */
describe('weeks of athletes with a life', () => {
  const athletes = Array.from({ length: 400 }, (_, i) => drawAthlete(1 + i));
  const measured = measureWeeks(
    athletes.map(({ input }) => input),
    buildWeek,
    athletes.map(({ truth }) => truth),
  );

  it('carries the load asked without a climb too steep', () => {
    expect(measured.rejected).toBe(0);
    expect(measured.loadGapPct).toBeLessThan(12); // 15.6
    expect(measured.under25Pct).toBeLessThan(55); // 67
    expect(measured.steep).toBeLessThanOrEqual(4); // 4
  });

  it('gives the race its sports and the athlete the days they keep', () => {
    expect(measured.raceSportsMissing).toBeLessThan(18); // 32
    expect(measured.habitFitPct).toBeGreaterThan(68); // 64.3
    expect(measured.carriedPct).toBeGreaterThan(60); // 56.5
    expect(measured.keyKeptPct).toBeGreaterThan(67); // 65
  });
});
