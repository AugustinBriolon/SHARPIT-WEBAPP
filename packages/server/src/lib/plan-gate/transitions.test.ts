import { describe, expect, it } from 'vitest';
import { transitionOn } from '@sharpit/app/lib/plan-gate/transition';
import { evaluatePlan } from './evaluate-plan';
import { baseContext, baseProposal } from './test-fixtures';
import { illDaysOf, raceRecoveredFrom, raceWindows, transitionsOf } from './transitions';

type Goals = Parameters<typeof raceWindows>[0];

const race = (more: object = {}) =>
  ({
    id: 'g1',
    kind: 'RACE',
    title: 'Ironman',
    achieved: false,
    priority: 'A',
    targetDate: new Date('2026-07-12T00:00:00Z'),
    raceFormat: 'Triathlon XXL',
    targetPerformance: null,
    discipline: 'TRIATHLON',
    formatKey: 'TRI_XXL',
    swimM: 3800,
    bikeM: 180000,
    runM: 42195,
    ...more,
  }) as unknown as Goals[number];

const active = { status: 'active', retention: { kind: 'until_modified' } } as const;

describe('the races a day still recovers from', () => {
  it('reads a race already run, ticked as done or not', () => {
    for (const achieved of [false, true]) {
      const windows = raceWindows([race({ achieved })], '2026-07-13');
      expect(windows.map(({ from, to, noRun }) => [from, to, noRun])).toEqual([
        ['2026-07-13', '2026-07-22', true],
        ['2026-07-23', '2026-08-02', false],
      ]);
    }
  });

  it('forgets a race once its recovery is behind, and a goal that is no race', () => {
    expect(raceWindows([race()], '2026-08-15')).toEqual([]);
    expect(raceWindows([race({ kind: 'METRIC' })], '2026-07-13')).toEqual([]);
  });

  it('reads the format in words when the race has no fields', () => {
    const goal = race({ discipline: null, formatKey: null, runM: null, bikeM: null, swimM: null });
    expect(raceWindows([goal], '2026-07-13').at(-1)?.to).toBe('2026-08-02');
  });
});

describe('the days ill', () => {
  it('holds the days lived and those the athlete announced', () => {
    const sick = { status: 'sick', retention: { kind: 'until_date', untilDate: '2026-07-16' } };
    expect(illDaysOf([{ day: '2026-07-14', status: 'sick' }], sick as never, '2026-07-15')).toEqual(
      ['2026-07-14', '2026-07-15', '2026-07-16'],
    );
  });

  it('opens careful days from the first day back', () => {
    const lived = ['2026-07-12', '2026-07-13', '2026-07-14'].map((day) => ({
      day,
      status: 'sick' as const,
    }));
    const windows = transitionsOf({ goals: [], lived, status: active, today: '2026-07-15' });
    expect(transitionOn(windows, '2026-07-15')?.short).toBe(true);
    expect(transitionOn(windows, '2026-07-17')?.short).toBe(false);
    expect(transitionOn(windows, '2026-07-18')).toBeNull();
  });
});

describe('what the Gate refuses on those days', () => {
  const context = baseContext({ transitions: raceWindows([race()], '2026-07-13') });
  const judged = (more: object) =>
    evaluatePlan(context, [baseProposal({ date: '2026-07-17', ...more })]).sessions[0]!;

  it('refuses a run too soon, a long ride and anything hard', () => {
    expect(judged({ type: 'RUN', durationMin: 30 }).status).toBe('REJECTED');
    expect(judged({ type: 'BIKE', durationMin: 120 }).status).toBe('REJECTED');
    const hard = judged({ type: 'BIKE', durationMin: 40, intensity: 'THRESHOLD' });
    expect(hard.saferAlternative?.intensity).toBe('ENDURANCE');
    expect(judged({ type: 'BIKE', durationMin: 40 }).status).not.toBe('REJECTED');
  });

  it('gives the running back once its days are over', () => {
    expect(judged({ date: '2026-07-24', durationMin: 50 }).status).not.toBe('REJECTED');
  });
});

describe('the day to ask for the next goal', () => {
  it('is the one after the recovery, and no other', () => {
    const asked = ['2026-08-01', '2026-08-02', '2026-08-03', '2026-08-04'].map((day) =>
      raceRecoveredFrom([race({ achieved: true })], day),
    );
    expect(asked).toEqual([null, null, { goalId: 'g1' }, null]);
  });

  it('never comes with another race ahead', () => {
    const next = race({ id: 'g2', targetDate: new Date('2026-10-11T00:00:00Z') });
    expect(raceRecoveredFrom([race(), next], '2026-08-03')).toBeNull();
  });
});
