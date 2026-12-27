import { describe, expect, it } from 'vitest';
import {
  costOfLaid,
  sizeOfSpace,
  solveWeek,
  type DayOption,
  type Job,
  type WeekSpace,
} from './week-solver';
import type { WeekWish } from './week-search';

function random(seed: number) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const SPORTS = ['RUN', 'BIKE', 'SWIM'];

/** A week's space and an athlete to judge it, drawn at random. */
function drawn(seed: number): { space: WeekSpace; wish: WeekWish } {
  const next = random(seed);
  const chance = (p: number) => next() < p;
  const sports = SPORTS.slice(0, 1 + Math.floor(next() * 3));
  const option = (offset: number, job: Job, type: string, min: number, max: number) => ({
    offset,
    job,
    type,
    min,
    max: Math.round(max * (0.6 + 0.4 * next())),
    rate: job === 'hard' ? 1 : 0.7,
    weight: job === 'strength' ? 0 : { long: 1.8, hard: 1.3, easy: 1 }[job as 'long'],
  });
  const days = Array.from({ length: 7 }, (_, offset) => offset)
    .filter(() => chance(0.8))
    .map((offset): DayOption[] => [
      ...sports.map((type) => ({
        ...option(offset, 'easy', type, 30, 90),
        after: option(offset, 'easy', type, 20, 50),
      })),
      ...sports.filter(() => chance(0.7)).map((type) => option(offset, 'hard', type, 40, 100)),
      ...sports.filter(() => chance(0.6)).map((type) => option(offset, 'long', type, 60, 200)),
      ...(chance(0.8) ? [option(offset, 'strength', 'STRENGTH', 45, 80)] : []),
    ]);
  const kept = Array.from({ length: 7 }, next);
  const rough = Array.from({ length: 7 }, () => (chance(0.2) ? next() : 0));
  const target = 120 + Math.round(next() * 300);
  const isRace = sports.length > 1 && chance(0.5);
  const share = Object.fromEntries(sports.map((type) => [type, 1 / sports.length]));
  return {
    space: {
      days,
      sessions: Math.min(days.length, 2 + Math.floor(next() * 4)),
      hard: Math.floor(next() * 3),
      strength: chance(0.5) && days.some((d) => d.some((o) => o.job === 'strength')) ? 1 : 0,
      long: 1,
      target,
    },
    wish: {
      days: 7,
      targetLoad: target,
      hard: 1,
      rhythm: 4,
      share,
      carries: (sport) => (sport === 'RUN' ? 1 : 0.6),
      longSport: sports[0],
      tired: chance(0.3) ? [1] : [],
      rough: (offset) => rough[offset],
      raceShare: isRace ? share : {},
      raceSports: isRace ? sports : chance(0.5) ? [sports[0]] : [],
      longGoal: () => 120,
      kept: (offset) => kept[offset],
      suits: (offset, _, isLong) => !isLong || offset >= 5,
      named: chance(0.3) ? [2, 3] : [],
      lastLong: chance(0.3) ? -1 : null,
      hardGap: chance(0.3) ? 3 : 2,
      busy: [],
      hardAround: chance(0.3) ? [-1] : [],
      inPlace: new Set(),
    },
  };
}

describe('the exact search for a week', () => {
  it('finds the best of every week there is, as reading them all does', () => {
    let weeks = 0;
    for (let seed = 1; seed <= 400; seed += 1) {
      const { space, wish } = drawn(seed);
      const size = sizeOfSpace(space);
      if (size === 0) {
        continue;
      }
      // Asked for as many weeks as there are, no branch is ever left: every one is written.
      const all = solveWeek([{ space, wish }], Number.MAX_SAFE_INTEGER);
      const best = solveWeek([{ space, wish }], 5);
      expect(all.weeks, `seed ${seed}`).toHaveLength(size);
      for (const { options, cost } of all.weeks.slice(0, 200)) {
        expect(cost, `seed ${seed}`).toBeCloseTo(costOfLaid(options, space.target, wish), 6);
      }
      const costs = all.weeks.slice(0, 5).map((week) => week.cost);
      best.weeks.forEach((week, i) => expect(week.cost, `seed ${seed}`).toBeCloseTo(costs[i], 6));
      expect(best.weeks, `seed ${seed}`).toHaveLength(costs.length);
      weeks += size;
    }
    expect(weeks).toBeGreaterThan(50_000);
  });
});
