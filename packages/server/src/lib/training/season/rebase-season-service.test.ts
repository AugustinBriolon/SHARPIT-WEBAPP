import { beforeEach, describe, expect, it, vi } from 'vitest';
import { generateMacroPlan } from '@sharpit/app/lib/training/periodization';
import { raceDemandsFor } from '@sharpit/app/lib/training/periodization/race-demands';

const update = vi.fn((args: unknown) => args);
const transaction = vi.fn();
const getActiveTrainingPlan = vi.fn();
const loadDays = vi.fn();
const ticked = vi.fn();

vi.mock('@sharpit/db/client', () => ({
  prisma: {
    plannedSession: { findMany: () => ticked() },
    planWeek: { update: (args: unknown) => update(args) },
    $transaction: (work: unknown) => transaction(work),
  },
}));
vi.mock('@sharpit/server/lib/queries', () => ({
  getActiveTrainingPlan: () => getActiveTrainingPlan(),
  getGoals: async () => [{ id: 'race', raceFormat: 'Triathlon XXL' }],
}));
vi.mock('@sharpit/server/lib/training/pmc/pmc-server', () => ({
  loadAthletePmcAnchor: async () => ({ ctl: 28 }),
  loadDailyTrainingStressEntries: () => loadDays(),
}));
vi.mock('@sharpit/server/lib/travel-context/service', () => ({
  listTravelContexts: async () => [],
}));

const { mondayOf, pastWeeks, rebaseActiveSeason } = await import('./rebase-season-service');

const draft = generateMacroPlan({
  raceDate: new Date('2027-10-10T00:00:00Z'),
  startDate: new Date('2026-11-16T00:00:00Z'),
  baselineCtl: 34,
  demands: raceDemandsFor('Triathlon XXL'),
});
// Plan weeks come back from the database at UTC midnight.
const weeks = draft.weeks.map((week, i) => ({
  ...week,
  weekStart: new Date(Date.UTC(2026, 10, 16) + i * 7 * 86_400_000),
}));

/** The same load every day for the eight weeks before 28 December. */
const everyDay = (load: number) =>
  Array.from({ length: 56 }, (_, i) => ({
    date: new Date(Date.UTC(2026, 11, 27, 12) - i * 86_400_000),
    load,
  }));

describe('the season drawn again on Monday', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ticked.mockResolvedValue([]);
    getActiveTrainingPlan.mockResolvedValue({ id: 'p', goalId: 'race', baselineCtl: 34, weeks });
  });

  it('finds the Monday of any day, Sunday included', () => {
    expect(mondayOf('2026-12-28').toISOString()).toBe('2026-12-28T00:00:00.000Z');
    expect(mondayOf('2027-01-03').toISOString()).toBe('2026-12-28T00:00:00.000Z');
  });

  it('sums each full week beside what the plan asked', () => {
    const past = pastWeeks(new Date('2026-12-28T00:00:00Z'), everyDay(10), weeks);
    expect(past.map((week) => week.load)).toEqual(Array(8).fill(70));
    // The plan starts on 16 November: nothing was asked of the two weeks before it.
    expect(past.filter((week) => week.targetLoad === null)).toHaveLength(2);
  });

  it('writes only the weeks from this Monday on', async () => {
    loadDays.mockResolvedValue(everyDay(20));
    expect(await rebaseActiveSeason('a', '2026-12-28')).toBe(true);
    const indexes = update.mock.calls.map(
      ([args]) =>
        (args as { where: { planId_weekIndex: { weekIndex: number } } }).where.planId_weekIndex
          .weekIndex,
    );
    expect(Math.min(...indexes)).toBe(6);
    expect(indexes).toHaveLength(weeks.length - 6);
    expect(transaction).toHaveBeenCalledTimes(1);
  });

  it('writes nothing when the athlete is on track', async () => {
    loadDays.mockResolvedValue(everyDay(38));
    expect(await rebaseActiveSeason('a', '2026-12-28')).toBe(false);
    expect(transaction).not.toHaveBeenCalled();
  });

  it.each([
    ['nothing was recorded at all', { days: [], plan: {} }],
    ['its race was deleted', { days: everyDay(20), plan: { goalId: null } }],
  ])('leaves the season alone when %s', async (_case, { days, plan }) => {
    loadDays.mockResolvedValue(days);
    getActiveTrainingPlan.mockResolvedValue({
      id: 'p',
      goalId: 'race',
      baselineCtl: 34,
      weeks,
      ...plan,
    });
    expect(await rebaseActiveSeason('a', '2026-12-28')).toBe(false);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('counts a session ticked by hand', async () => {
    loadDays.mockResolvedValue([]);
    ticked.mockResolvedValue(
      everyDay(38).map((day) => ({ ...day, completed: true, activityId: null })),
    );
    expect(await rebaseActiveSeason('a', '2026-12-28')).toBe(false);
  });
});
