import { addDays, format } from 'date-fns';
import { describe, expect, it } from 'vitest';
import {
  EASY_DAY_MINUTES,
  shiftDay,
  windowsAfterIllness,
  windowsAfterRace,
} from '@sharpit/app/lib/plan-gate/transition';
import type { GateContext } from '@sharpit/app/lib/plan-gate/types';
import { evaluatePlan } from '@sharpit/server/lib/plan-gate/evaluate-plan';
import { PLAN_GATE_HIGH_INTENSITY } from '@sharpit/server/lib/plan-gate/high-intensity';
import { baseContext, decisionState } from '@sharpit/server/lib/plan-gate/test-fixtures';
import { proposalsOf } from './week-bench';
import { buildWeek, type EngineWeek, type WeekEngineInput } from './week-engine';

/**
 * The weeks a coach is judged on (ADR-250): the race's, the one after it, back from an illness and
 * back from an absence. Written before the engine knew them, against what a coach would refuse.
 */
const START = new Date(2026, 5, 1); // Monday
const at = (offset: number) => format(addDays(START, offset), 'yyyy-MM-dd');
const hard = (week: EngineWeek) =>
  week.sessions.filter((s) => PLAN_GATE_HIGH_INTENSITY.has(s.intensity));
const load = (week: EngineWeek) => week.sessions.reduce((sum, s) => sum + s.load, 0);
const describeWeek = (week: EngineWeek) =>
  week.sessions.map((s) => `${s.dayOffset}:${s.type}:${s.intensity}:${s.durationMin}`).join(' ');

const RACES = {
  sprint: { discipline: 'TRIATHLON', runM: 5000, bikeM: 20000, swimM: 750 },
  olympic: { discipline: 'TRIATHLON', runM: 10000, bikeM: 40000, swimM: 1500 },
  half: { discipline: 'TRIATHLON', runM: 21097, bikeM: 90000, swimM: 1900 },
  full: { discipline: 'TRIATHLON', runM: 42195, bikeM: 180000, swimM: 3800 },
  duathlon: { discipline: 'DUATHLON', runM: 10000, bikeM: 40000, swimM: null },
  marathon: { discipline: 'RUN', runM: 42195, bikeM: null, swimM: null },
} as const;
type RaceName = keyof typeof RACES;
const SPORTS_OF = { TRIATHLON: ['BIKE', 'RUN', 'SWIM'], DUATHLON: ['BIKE', 'RUN'], RUN: ['RUN'] };

/** An athlete whose last six weeks carried `weeks`, oldest first. */
function athlete(
  weeks: number[],
  sessions: number,
  gate: Partial<GateContext> = {},
  more: Partial<WeekEngineInput> = {},
): WeekEngineInput {
  return {
    start: START,
    days: 7,
    gate: baseContext({
      now: addDays(START, -0.2),
      trainingDayId: at(-1),
      decision: decisionState(),
      practicedSports: ['run', 'bike', 'swim', 'triathlon', 'strength'],
      declaredSessionsPerWeek: sessions,
      dailyTrainingStress: weeks.flatMap((total, i) =>
        [0, 1, 2, 3, 5, 6].map((day) => ({
          date: addDays(START, (i - weeks.length) * 7 + day),
          load: total / 6,
        })),
      ),
      ...gate,
    }),
    targetLoad: null,
    phase: null,
    races: [],
    history: [],
    locale: 'fr',
    profile: { thresholds: { run: true, bike: true, swim: true } },
    ...more,
  };
}

const rejected = (input: WeekEngineInput, week: EngineWeek) =>
  evaluatePlan(input.gate, proposalsOf(input, week)).sessions.filter((s) => s.status === 'REJECTED')
    .length;

describe('the week of the race', () => {
  const cases = (Object.keys(RACES) as RaceName[]).flatMap((name) =>
    [3, 4, 5, 6, 8].flatMap((sessions) =>
      [5, 6].flatMap((raceDay) => [0.5, 1, 1.5].map((size) => ({ name, sessions, raceDay, size }))),
    ),
  );
  const built = cases.map(({ name, sessions, raceDay, size }) => {
    const input = athlete(
      [300, 320, 330, 220, 200, 150].map((week) => week * size),
      sessions,
      { planWeeks: [{ weekStart: START, phase: 'RACE', targetLoad: 90 * size }] },
      {
        races: [at(raceDay)],
        profile: {
          thresholds: { run: true, bike: true, swim: true },
          goal: { date: at(raceDay), ...RACES[name] },
        },
      },
    );
    return { name, raceDay, sessions, input, week: buildWeek(input) };
  });

  it('holds every sport of the race, whatever the rhythm and the load', () => {
    const missing = built.filter(({ name, week }) =>
      SPORTS_OF[RACES[name].discipline].some(
        (sport) => !week.sessions.some((s) => s.type === sport),
      ),
    );
    expect(
      missing.map(
        ({ name, sessions, raceDay, week }) =>
          `${name} ${sessions} ${raceDay} ${describeWeek(week)}`,
      ),
    ).toEqual([]);
  });

  it('holds nothing long, nothing hard and nothing the Gate refuses', () => {
    for (const { input, week } of built) {
      expect(
        Math.max(...week.sessions.map((s) => s.durationMin)),
        describeWeek(week),
      ).toBeLessThanOrEqual(60);
      expect(hard(week)).toEqual([]);
      expect(rejected(input, week)).toBe(0);
    }
  });

  it('rests two days out, and touches the race’s effort three days out at the latest', () => {
    for (const { raceDay, week } of built) {
      expect(
        week.sessions.some((s) => s.dayOffset === raceDay - 2),
        describeWeek(week),
      ).toBe(false);
      const late = week.sessions.filter((s) => s.dayOffset > raceDay - 3 && s.dayOffset < raceDay);
      expect(late.every((s) => (s.endurancePrescription?.blocks.length ?? 0) <= 3)).toBe(true);
      expect(late.reduce((sum, s) => sum + s.durationMin, 0)).toBeLessThanOrEqual(30);
    }
  });

  it('reminds the sports on the days left when the week is short of them', () => {
    const goal = { date: at(6), ...RACES.olympic };
    const input = athlete(
      [300, 300, 300, 300, 200, 150],
      5,
      { declaredWeekdays: [2, 4, 6, 0] },
      { races: [at(6)], profile: { thresholds: { run: true, bike: true, swim: true }, goal } },
    );
    const week = buildWeek(input);
    expect(new Set(week.sessions.map((s) => s.type))).toEqual(new Set(['BIKE', 'SWIM', 'RUN']));
  });

  it('writes the days around the race when the window holds more than its week', () => {
    const goal = { date: at(9), ...RACES.sprint };
    const transitions = windowsAfterRace({ ...RACES.sprint, date: at(9), priority: 'A' });
    const input = athlete(
      [300, 300, 300, 300, 220, 200],
      6,
      { transitions },
      { days: 14, races: [at(9)], profile: { goal } },
    );
    const offsets = buildWeek(input).sessions.map((s) => s.dayOffset);
    expect(offsets.some((d) => d < 3)).toBe(true);
    expect(offsets.some((d) => d > 9)).toBe(true);
    expect(offsets).not.toContain(9);
  });

  it('leaves a step race to its own short taper', () => {
    const input = athlete(
      [300, 300, 300, 300, 300, 300],
      6,
      {},
      {
        races: [at(6)],
        stepRaces: [{ date: at(6), priority: 'B' }],
        profile: { goal: { date: at(6), ...RACES.olympic } },
      },
    );
    expect(buildWeek(input).sessions.some((s) => s.title.includes('Rappel'))).toBe(false);
  });
});

describe('the weeks after a race', () => {
  const after = (name: RaceName, daysAgo: number, priority: 'A' | 'B' | 'C' = 'A') => {
    const transitions = windowsAfterRace({ ...RACES[name], date: at(-daysAgo), priority });
    const input = athlete([620, 640, 660, 420, 340, 780], 8, { transitions });
    return { input, week: buildWeek(input), transitions };
  };

  it('asks nothing hard, nothing long and no run too soon the day after a full distance', () => {
    const { input, week } = after('full', 1);
    expect(week.sessions.length).toBeGreaterThan(0);
    expect(hard(week)).toEqual([]);
    expect(week.sessions.some((s) => s.type === 'RUN')).toBe(false);
    expect(Math.max(...week.sessions.map((s) => s.durationMin))).toBeLessThanOrEqual(45);
    expect(load(week)).toBeLessThan(660 * 0.3);
    expect(rejected(input, week)).toBe(0);
  });

  it.each([
    ['sprint', 3],
    ['olympic', 7],
    ['half', 14],
    ['marathon', 14],
    ['full', 21],
  ] as const)('keeps %s easy for %i days, then lets go', (name, days) => {
    for (const daysAgo of [1, 8, 15]) {
      const { week } = after(name, daysAgo);
      const held = week.sessions.filter((s) => s.dayOffset + daysAgo <= days);
      expect(held.every((s) => !PLAN_GATE_HIGH_INTENSITY.has(s.intensity))).toBe(true);
      expect(
        held.every(
          (s) => s.durationMin <= (EASY_DAY_MINUTES[s.type as keyof typeof EASY_DAY_MINUTES] ?? 60),
        ),
      ).toBe(true);
    }
  });

  it('gives a short B race its three easy days, a long one its whole recovery', () => {
    expect(after('olympic', 1, 'B').transitions.at(-1)?.to).toBe(at(2));
    expect(after('half', 1, 'B').transitions.at(-1)?.to).toBe(at(13));
    expect(after('half', 1, 'C').transitions.at(-1)?.to).toBe(at(0));
    expect(hard(after('olympic', 1, 'B').week).every((s) => s.dayOffset > 2)).toBe(true);
  });

  it('comes back by a step when a long recovery ends', () => {
    const transitions = windowsAfterRace({ ...RACES.half, date: at(-15), priority: 'A' });
    const week = buildWeek(athlete([540, 550, 300, 460, 190, 260], 8, { transitions }));
    expect(load(week)).toBeLessThanOrEqual(540 * 0.7 * 1.05);
    expect(hard(week).length).toBeLessThanOrEqual(1);
  });
});

describe('back from an illness', () => {
  const ill = (from: number, to: number) => {
    const days = Array.from({ length: to - from + 1 }, (_, i) => at(from + i));
    return windowsAfterIllness(days);
  };

  it('counts as many careful days as days ill, two to seven', () => {
    const careful = (length: number) => {
      const windows = ill(-length, -1);
      return [windows[0]!.from, windows[1]!.to];
    };
    expect(careful(1)).toEqual([at(0), at(1)]);
    expect(careful(4)).toEqual([at(0), at(3)]);
    expect(careful(12)).toEqual([at(0), at(6)]);
  });

  it('does not cram the week into the days left', () => {
    const input = athlete([525, 530, 535, 540, 530, 540], 8, {
      activityStatus: { status: 'sick', untilDate: at(3) },
      transitions: ill(-2, 3),
    });
    const week = buildWeek(input);
    expect(week.sessions.every((s) => s.dayOffset > 3)).toBe(true);
    expect(hard(week)).toEqual([]);
    expect(Math.max(...week.sessions.map((s) => s.durationMin))).toBeLessThanOrEqual(60);
    expect(week.sessions.reduce((sum, s) => sum + s.durationMin, 0)).toBeLessThan(180);
    expect(rejected(input, week)).toBe(0);
  });

  it('starts short on the first day « Actif » after three days ill', () => {
    const week = buildWeek(
      athlete([400, 400, 400, 400, 400, 250], 6, { transitions: ill(-3, -1) }),
    );
    const first = week.sessions.filter((s) => s.dayOffset < 3);
    expect(first.every((s) => s.durationMin <= 45 || s.dayOffset === 2)).toBe(true);
    expect(hard(week).every((s) => s.dayOffset > 2)).toBe(true);
  });
});

describe('back from an absence', () => {
  const season = (last: number, sessions: number, target = 560) =>
    athlete([525, 530, 535, 400, 540, last], sessions, {
      planWeeks: [
        { weekStart: addDays(START, -7), phase: 'BUILD', targetLoad: 540 },
        { weekStart: START, phase: 'BUILD', targetLoad: target },
      ],
    });

  it.each([5, 6, 7, 8])(
    'never makes the week after a missed one the biggest (%i sessions)',
    (n) => {
      const week = buildWeek(season(0, n));
      expect(load(week)).toBeLessThanOrEqual(535 * 0.7 * 1.05);
      expect(
        week.sessions.some((s) => s.intensity === 'VO2MAX' || s.intensity === 'THRESHOLD'),
      ).toBe(false);
    },
  );

  it('does not take a light week the plan asked for as an absence', () => {
    const input = athlete([525, 530, 535, 400, 540, 230], 6, {
      planWeeks: [
        { weekStart: addDays(START, -7), phase: 'BUILD', targetLoad: 240, isDeload: true },
        { weekStart: START, phase: 'BUILD', targetLoad: 540 },
      ],
    });
    expect(load(buildWeek(input))).toBeGreaterThan(535 * 0.75);
  });

  it('leaves a usual week as it was', () => {
    expect(load(buildWeek(season(500, 6)))).toBeGreaterThan(535 * 0.75);
  });
});

it('reads a day shift across a month and a clock change', () => {
  expect(shiftDay('2026-03-28', 2)).toBe('2026-03-30');
  expect(shiftDay('2026-03-01', -1)).toBe('2026-02-28');
});
