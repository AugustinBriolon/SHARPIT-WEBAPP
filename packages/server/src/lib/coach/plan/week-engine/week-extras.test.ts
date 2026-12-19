import { addDays, format } from 'date-fns';
import { describe, expect, it } from 'vitest';
import type { GateContext, GateProposal } from '@sharpit/app/lib/plan-gate/types';
import { evaluatePlan } from '@sharpit/server/lib/plan-gate/evaluate-plan';
import { baseContext, decisionState } from '@sharpit/server/lib/plan-gate/test-fixtures';
import { buildWeek, type WeekEngineInput } from './week-engine';

/** Bricks, second sessions and public holidays (ADR-208). */

const START = new Date(2026, 6, 20); // Monday
const key = (offset: number) => format(addDays(START, offset), 'yyyy-MM-dd');

function stress(weekly: number): GateContext['dailyTrainingStress'] {
  return Array.from({ length: 56 }, (_, i) => addDays(START, -56 + i))
    .filter((date) => date.getDay() !== 5)
    .map((date) => ({ date, load: Math.round(weekly / 6) }));
}

function input(gate: Partial<GateContext> = {}, more: Partial<WeekEngineInput> = {}) {
  return {
    start: START,
    days: 7,
    gate: {
      ...baseContext({
        now: new Date(2026, 6, 19, 20),
        trainingDayId: '2026-07-19',
        decision: decisionState(),
        dailyTrainingStress: stress(320),
        declaredSessionsPerWeek: 6,
        practicedSports: ['triathlon'],
      }),
      ...gate,
    },
    targetLoad: null,
    phase: 'BUILD' as const,
    races: [],
    history: [],
    locale: 'fr' as const,
    ...more,
  } satisfies WeekEngineInput;
}

function proposals(engine: WeekEngineInput): GateProposal[] {
  return buildWeek(engine).sessions.map((s) => ({
    sessionId: null,
    action: 'ADD',
    date: key(s.dayOffset),
    startTime: s.startTime,
    type: s.type,
    intensity: s.intensity,
    durationMin: s.durationMin,
    load: s.load,
    title: s.title,
    rationale: s.rationale,
    brick: s.brick ?? null,
  }));
}

describe('a triathlete’s brick', () => {
  it('runs twenty easy minutes off the long ride, as one session to the Gate', () => {
    const engine = input();
    const week = buildWeek(engine);
    const legs = week.sessions.filter((s) => s.brick);

    expect(legs.map((s) => s.type)).toEqual(['BIKE', 'RUN']);
    expect(legs[1]).toMatchObject({
      durationMin: 20,
      intensity: 'ENDURANCE',
      title: 'Course · Enchaînement',
    });
    expect(legs[0].dayOffset).toBe(legs[1].dayOffset);
    const gate = evaluatePlan(
      { ...engine.gate, planWindow: { start: START, days: 7 } },
      proposals(engine),
    );
    expect(gate.planLevelFindings.map((f) => f.ruleCode)).not.toContain(
      'AVAILABILITY_SESSION_COUNT',
    );
  });

  it('starts the run as the ride ends, with no gap asked between the two', () => {
    const engine = input({
      declaredWeek: {
        version: 1,
        targetSessionsPerWeek: 6,
        availableWeekdays: [],
        earliestStart: '07:00',
        latestEnd: '21:00',
        minHoursBetweenSessions: 4,
      },
    });
    const [ride, run] = buildWeek(engine).sessions.filter((s) => s.brick);
    const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

    expect(minutes(run.startTime!)).toBe(minutes(ride.startTime!) + ride.durationMin);
    const gate = evaluatePlan(
      { ...engine.gate, planWindow: { start: START, days: 7 } },
      proposals(engine),
    );
    expect(gate.planLevelFindings.map((f) => f.ruleCode)).not.toContain('AVAILABILITY_GAP');
  });

  it('is not for a base week, a runner, a novice or a sore running zone', () => {
    const bricks = (engine: WeekEngineInput) => buildWeek(engine).sessions.filter((s) => s.brick);
    expect(bricks(input({}, { phase: 'BASE' }))).toEqual([]);
    expect(bricks(input({ practicedSports: ['run', 'bike'] }))).toEqual([]);
    expect(bricks(input({ dailyTrainingStress: [] }))).toEqual([]);
    expect(
      bricks(
        input({
          trainingZones: [
            {
              bodyRegion: 'Genou',
              type: 'PAIN',
              status: 'ACTIVE',
              severity: 5,
              affectsTraining: true,
            },
          ],
        }),
      ),
    ).toEqual([]);
  });
});

describe('second sessions', () => {
  it('gives an athlete who asks nine sessions two short easy ones, on the hard days', () => {
    const week = buildWeek(
      input({ declaredSessionsPerWeek: 9, practicedSports: ['run'] }, { phase: 'BASE' }),
    );
    const byDay = new Map<number, typeof week.sessions>();
    for (const s of week.sessions) {
      byDay.set(s.dayOffset, [...(byDay.get(s.dayOffset) ?? []), s]);
    }
    const doubles = [...byDay.values()].filter((day) => day.length === 2);

    expect(week.sessions).toHaveLength(9);
    expect(doubles).toHaveLength(2);
    for (const [first, second] of doubles) {
      expect(['TEMPO', 'THRESHOLD', 'VO2MAX']).toContain(first.intensity);
      expect(second).toMatchObject({ intensity: 'RECOVERY' });
      expect(second.durationMin).toBeLessThanOrEqual(45);
      expect(second.rationale).toContain('Deuxième séance');
    }
  });

  it('gives none to a level that cannot take them, nor for seven sessions', () => {
    const count = (gate: Partial<GateContext>) =>
      buildWeek(input(gate, { phase: 'BASE' })).sessions.length;
    expect(
      count({ declaredSessionsPerWeek: 9, dailyTrainingStress: stress(120) }),
    ).toBeLessThanOrEqual(7);
    expect(count({ declaredSessionsPerWeek: 7 })).toBeLessThanOrEqual(7);
  });

  it('sets the second one four hours after the first, or leaves it out', () => {
    const hours = { version: 1 as const, targetSessionsPerWeek: 9, availableWeekdays: [] };
    const roomy = buildWeek(
      input(
        {
          declaredSessionsPerWeek: 9,
          practicedSports: ['run'],
          declaredWeek: { ...hours, earliestStart: '06:00', latestEnd: '21:00' },
        },
        { phase: 'BASE' },
      ),
    );
    const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
    const monday = roomy.sessions.filter((s) => s.dayOffset === roomy.sessions[0].dayOffset);
    if (monday.length === 2) {
      expect(minutes(monday[1].startTime!)).toBeGreaterThanOrEqual(
        minutes(monday[0].startTime!) + monday[0].durationMin + 240,
      );
    }
    const tight = buildWeek(
      input(
        {
          declaredSessionsPerWeek: 9,
          practicedSports: ['run'],
          declaredWeek: { ...hours, earliestStart: '18:00', latestEnd: '20:00' },
        },
        { phase: 'BASE' },
      ),
    );
    expect(new Set(tight.sessions.map((s) => s.dayOffset)).size).toBe(tight.sessions.length);
  });
});

describe('a public holiday', () => {
  const shortDays = {
    version: 1 as const,
    targetSessionsPerWeek: 6,
    availableWeekdays: [],
    days: {
      '1': { length: 'short' as const },
      '2': { length: 'short' as const },
      '3': { length: 'short' as const, slots: [{ start: '18:00', end: '19:00' }] },
      '4': { length: 'short' as const },
      '5': { length: 'short' as const },
    },
  };

  it('is not the short working day the athlete described', () => {
    const wednesday = (holidays: string[]) =>
      buildWeek(
        input({ declaredWeek: shortDays, publicHolidays: holidays }, { phase: 'BASE' }),
      ).sessions.find((s) => s.dayOffset === 2);
    expect(wednesday([])?.startTime).toBe('18:00');
    expect(wednesday([])?.durationMin).toBeLessThanOrEqual(60);
    expect(wednesday([key(2)])?.startTime).toBeNull();
  });

  it('is not judged as a short day by the Gate', () => {
    const context = baseContext({ declaredWeek: shortDays, planWindow: { start: START, days: 7 } });
    const long: GateProposal = {
      sessionId: null,
      action: 'ADD',
      date: key(2),
      startTime: null,
      type: 'BIKE',
      intensity: 'ENDURANCE',
      durationMin: 120,
      load: 80,
      title: 'Sortie',
      rationale: null,
    };
    const codes = (holidays: string[]) =>
      evaluatePlan({ ...context, publicHolidays: holidays }, [long]).planLevelFindings.map(
        (f) => f.ruleCode,
      );
    expect(codes([])).toContain('AVAILABILITY_LONG_ON_SHORT_DAY');
    expect(codes([key(2)])).not.toContain('AVAILABILITY_LONG_ON_SHORT_DAY');
  });
});

describe('a hiker’s week (ADR-211)', () => {
  const runner = (more: Partial<GateContext> = {}, extra: Partial<WeekEngineInput> = {}) =>
    input(
      {
        practicedSports: ['run', 'hike'],
        declaredSessionsPerWeek: 4,
        dailyTrainingStress: stress(220),
        ...more,
      },
      extra,
    );

  it('holds one easy hike on a free weekend day, accepted by the full Gate', () => {
    const engine = runner();
    const hikes = buildWeek(engine).sessions.filter((s) => s.type === 'HIKE');
    expect(hikes).toHaveLength(1);
    const [hike] = hikes;
    expect(hike.intensity).toBe('ENDURANCE');
    expect([0, 6]).toContain(addDays(START, hike.dayOffset).getDay());
    expect(hike.durationMin).toBeGreaterThanOrEqual(60);
    const result = evaluatePlan(engine.gate, proposals(engine));
    expect(result.sessions.every((s) => s.status !== 'REJECTED')).toBe(true);
  });

  it('holds none for an athlete who does not hike', () => {
    const engine = runner({ practicedSports: ['run'] });
    expect(buildWeek(engine).sessions.some((s) => s.type === 'HIKE')).toBe(false);
  });

  it('holds none in a taper week', () => {
    const engine = runner({}, { phase: 'TAPER' });
    expect(buildWeek(engine).sessions.some((s) => s.type === 'HIKE')).toBe(false);
  });

  it('never takes a session’s place', () => {
    const without = buildWeek(runner({ practicedSports: ['run'] })).sessions;
    const withHike = buildWeek(runner()).sessions.filter((s) => s.type !== 'HIKE');
    expect(withHike.map((s) => `${s.dayOffset} ${s.type} ${s.intensity}`)).toEqual(
      without.map((s) => `${s.dayOffset} ${s.type} ${s.intensity}`),
    );
  });
});
