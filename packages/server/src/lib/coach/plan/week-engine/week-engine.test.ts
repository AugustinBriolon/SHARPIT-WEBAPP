import { addDays, format } from 'date-fns';
import { describe, expect, it } from 'vitest';
import { evaluatePlan } from '@sharpit/server/lib/plan-gate/evaluate-plan';
import { baseContext, decisionState, NOW } from '@sharpit/server/lib/plan-gate/test-fixtures';
import { coachPlanSchema } from '@sharpit/app/lib/validators/coach';
import { auditStrengthPrescription } from '@sharpit/server/lib/planned-session/strength/strength-session-template';
import { chooseKeySessions } from '@sharpit/app/lib/planned-session/key-sessions';
import type { GateContext } from '@sharpit/app/lib/plan-gate/types';
import { buildWeek, type WeekEngineInput } from './week-engine';

const START = new Date(2026, 6, 20); // Monday

function history(daysPerWeek = 5, load = 60): GateContext['dailyTrainingStress'] {
  return Array.from({ length: 35 }, (_, i) => addDays(START, -35 + i))
    .filter((date) => date.getDay() < daysPerWeek + 1)
    .map((date) => ({ date, load }));
}

function input(
  overrides: Partial<WeekEngineInput> = {},
  gate: Partial<GateContext> = {},
): WeekEngineInput {
  return {
    start: START,
    days: 7,
    gate: baseContext({ dailyTrainingStress: history(), decision: decisionState(), ...gate }),
    targetLoad: null,
    phase: 'BUILD',
    races: [],
    history: [],
    locale: 'fr',
    ...overrides,
  };
}

const dateOf = (offset: number) => format(addDays(START, offset), 'yyyy-MM-dd');

function gateOf(week: ReturnType<typeof buildWeek>, context: GateContext) {
  return evaluatePlan(
    { ...context, planWindow: { start: START, days: 7 } },
    week.sessions.map((s) => ({
      sessionId: null,
      action: 'ADD' as const,
      date: dateOf(s.dayOffset),
      startTime: null,
      type: s.type,
      intensity: s.intensity,
      durationMin: s.durationMin,
      load: s.load,
      title: s.title,
      strengthPrescription: s.strengthPrescription ?? null,
      endurancePrescription: s.endurancePrescription ?? null,
      rationale: s.rationale,
    })),
  );
}

describe('buildWeek', () => {
  it('builds a full week the Gate rejects nothing of, near its target load', () => {
    const engine = input();
    const week = buildWeek(engine);
    const gate = gateOf(week, engine.gate);

    expect(gate.sessions.every((s) => s.status !== 'REJECTED')).toBe(true);
    const total = week.sessions.reduce((sum, s) => sum + s.load, 0);
    expect(Math.abs(total - week.targetLoad) / week.targetLoad).toBeLessThan(0.2);
    const hard = week.sessions.filter((s) =>
      ['TEMPO', 'THRESHOLD', 'VO2MAX'].includes(s.intensity),
    );
    expect(hard).toHaveLength(2);
    expect(Math.abs(hard[0].dayOffset - hard[1].dayOffset)).toBeGreaterThanOrEqual(2);
    // Six sessions hold one strength session; the second comes from seven (ADR-202).
    expect(week.sessions.filter((s) => s.type === 'STRENGTH')).toHaveLength(1);
    const keys = chooseKeySessions(week.sessions.map((s) => ({ ...s, date: dateOf(s.dayOffset) })));
    expect(keys.size).toBe(3);
  });

  it('writes sessions in the shape the generator stores', () => {
    const week = buildWeek(input());
    const stored = coachPlanSchema.safeParse({
      summary: week.summary,
      sessions: week.sessions.map((s) => ({ ...s, description: '', routines: null })),
    });
    expect(stored.success).toBe(true);
    for (const session of week.sessions.filter((s) => s.strengthPrescription)) {
      const audit = auditStrengthPrescription({
        durationMin: session.durationMin,
        prescription: session.strengthPrescription!,
      });
      expect(audit?.verdict ?? 'ok').toBe('ok');
    }
  });

  it('is the same week for the same athlete', () => {
    expect(buildWeek(input())).toEqual(buildWeek(input()));
  });

  it('keeps to the declared days', () => {
    const week = buildWeek(input({}, { declaredWeekdays: [1, 3, 6], declaredSessionsPerWeek: 3 }));
    const days = new Set(week.sessions.map((s) => addDays(START, s.dayOffset).getDay()));
    expect([...days].sort()).toEqual([1, 3, 6]);
  });

  it('leaves a trip without a bike free of rides, and a closed day empty', () => {
    const week = buildWeek(
      input(
        {},
        {
          restrictions: [
            {
              startDate: dateOf(1),
              endDate: dateOf(3),
              trainingConstraint: 'FULL',
              allowedDisciplines: ['RUN'],
            },
            {
              startDate: dateOf(5),
              endDate: dateOf(5),
              trainingConstraint: 'NONE',
              allowedDisciplines: [],
            },
          ],
        },
      ),
    );
    const onTrip = week.sessions.filter((s) => s.dayOffset >= 1 && s.dayOffset <= 3);
    expect(onTrip.every((s) => s.type === 'RUN')).toBe(true);
    expect(week.sessions.some((s) => s.dayOffset === 5)).toBe(false);
  });

  it('holds no hard session for an injured athlete, and none at all while sick', () => {
    const injured = buildWeek(
      input({}, { activityStatus: { status: 'injured', untilDate: null } }),
    );
    expect(injured.sessions.every((s) => ['RECOVERY', 'ENDURANCE'].includes(s.intensity))).toBe(
      true,
    );
    const sick = buildWeek(input({}, { activityStatus: { status: 'sick', untilDate: dateOf(2) } }));
    expect(sick.sessions.every((s) => s.dayOffset > 2)).toBe(true);
  });

  it('puts the hard sessions in the sport the athlete keeps best', () => {
    const kept = Array.from({ length: 8 }, (_, i) => ({
      date: dateOf(-30 + i),
      type: 'BIKE' as const,
      intensity: 'THRESHOLD' as const,
      completed: true,
    }));
    const missed = kept.map((entry) => ({ ...entry, type: 'RUN' as const, completed: false }));
    const week = buildWeek(input({ history: [...kept, ...missed] }));
    const hard = week.sessions.filter((s) =>
      ['TEMPO', 'THRESHOLD', 'VO2MAX'].includes(s.intensity),
    );
    expect(hard[0].type).toBe('BIKE');
    expect(hard[0].rationale).toContain('tiens le mieux');
  });

  it('writes in the athlete’s language', () => {
    expect(buildWeek(input({ locale: 'en' })).summary).toMatch(/^Build: \d+ sessions/);
  });

  it('starts a week with no history from the declared sessions', () => {
    const week = buildWeek(input({}, { dailyTrainingStress: [], declaredSessionsPerWeek: 4 }));
    expect(week.sessions).toHaveLength(4);
    expect(week.targetLoad).toBe(240);
  });

  it('makes the hard sessions easy when the athlete’s readings are too thin', () => {
    const week = buildWeek(input({}, { decision: null }));
    expect(
      week.sessions.every((s) => !['TEMPO', 'THRESHOLD', 'VO2MAX'].includes(s.intensity)),
    ).toBe(true);
    expect(week.sessions.some((s) => s.rationale.includes('lendemain'))).toBe(false);
  });

  it('keeps the long outing to a share of the week', () => {
    const week = buildWeek(input());
    const long = Math.max(...week.sessions.map((s) => s.load));
    expect(long / week.targetLoad).toBeLessThanOrEqual(0.36);
  });

  it('skips the days before now', () => {
    const week = buildWeek(input({ start: addDays(NOW, -3) }));
    expect(week.sessions.every((s) => s.dayOffset >= 3)).toBe(true);
  });
});
