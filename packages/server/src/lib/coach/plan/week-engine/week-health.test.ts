import { describe, expect, it } from 'vitest';
import {
  HEALTH_GROUND_CATALOG,
  healthAdviceOf,
  healthGroundsOweClearance,
  healthLimitsOf,
  type DeclaredHealthGround,
} from '@sharpit/app/lib/health-grounds/catalog';
import type { GateContext } from '@sharpit/app/lib/plan-gate/types';
import { evaluatePlan } from '@sharpit/server/lib/plan-gate/evaluate-plan';
import { physicalHealthData } from '@sharpit/server/lib/plan-gate/test-fixtures';
import { emptyWeekReason } from '../empty-week';
import { adjustWeek } from './adjust-week';
import { figureSportOf } from './engine-plan';
import { buildWeek, type EngineProfile, type EngineSession } from './week-engine';
import { allWorkflows } from './workflow-matrix';

/** The health an athlete declares changes the week (ADR-241): it was read by no code before. */

const workflow = (id: string) => allWorkflows().find((w) => w.id === id)!.input;

function weekWith(
  id: string,
  grounds: DeclaredHealthGround[],
  profile: Partial<EngineProfile> = {},
): EngineSession[] {
  const base = workflow(id);
  const gate: GateContext = {
    ...base.gate,
    medicalClearanceOwed: healthGroundsOweClearance(grounds),
    healthLimits: healthLimitsOf(grounds),
    healthAdvice: healthAdviceOf(grounds, 'fr'),
  };
  return buildWeek({ ...base, gate, profile: { ...base.profile, ...profile } }).sessions;
}

const exercises = (sessions: EngineSession[]) =>
  sessions.flatMap((s) => s.strengthPrescription?.sets.map((set) => set.exercise) ?? []);
const warmups = (sessions: EngineSession[]) =>
  sessions
    .filter((s) => ['TEMPO', 'THRESHOLD', 'VO2MAX'].includes(s.intensity))
    .map((s) => s.endurancePrescription?.blocks[0].steps[0]);

describe('the health declared', () => {
  it('rules running out with a vertebral fracture, and just after a birth', () => {
    for (const [key, stage] of [
      ['osteoporosis', 'vertebral_fracture'],
      ['postpartum', '6_to_12_weeks'],
      ['osteoarthritis', 'severe'],
    ]) {
      const week = weekWith('run+bike/advanced/BUILD/plain', [{ key, stage }]);
      expect(week.some((s) => s.type === 'BIKE')).toBe(true);
      expect(week.some((s) => s.type === 'RUN')).toBe(false);
    }
  });

  it('leaves only range work in the first weeks after a birth', () => {
    const week = weekWith('run+strength/intermediate/BASE/plain', [
      { key: 'postpartum', stage: 'under_6_weeks' },
    ]);
    expect(week.every((s) => s.type === 'STRENGTH')).toBe(true);
  });

  it('refuses the barred sport whoever proposes it', () => {
    const gate = {
      ...workflow('runner/advanced/BUILD/plain').gate,
      healthLimits: { noRun: true },
    };
    const run = {
      action: 'ADD',
      sessionId: null,
      date: '2026-07-21',
      type: 'RUN',
      intensity: 'ENDURANCE',
      durationMin: 40,
      load: 30,
      title: 'Footing',
    };
    const [session] = evaluatePlan(gate, [run] as never).sessions;
    expect(session.status).toBe('REJECTED');
  });

  it('takes the jumps and the loaded hinge out of strength', () => {
    const id = 'run+strength/advanced/BUILD/plain';
    const gym = { strengthVenue: 'gym' as const };
    expect(exercises(weekWith(id, [], gym))).toEqual(
      expect.arrayContaining(['Soulevé de terre roumain avec barre']),
    );
    const spared = exercises(
      weekWith(id, [{ key: 'osteoporosis', stage: 'vertebral_fracture' }], gym),
    );
    expect(spared).not.toContain('Soulevé de terre roumain avec barre');
    expect(spared).not.toContain('Sauts de cheville');
  });

  it('gives an asthmatic athlete fifteen minutes of warm-up, and says it', () => {
    const week = weekWith('runner/intermediate/BUILD/plain', [
      { key: 'asthma', stage: 'controlled' },
    ]);
    const opened = warmups(week);
    expect(opened.length).toBeGreaterThan(0);
    for (const step of opened) {
      expect(step?.minutes).toBeGreaterThanOrEqual(15);
    }
    const outings = week.filter((s) => s.type !== 'STRENGTH');
    expect(outings.every((s) => s.rationale?.includes('15 minutes'))).toBe(true);
  });

  it('keeps outings short when sugar drops', () => {
    const week = weekWith('run+bike/advanced/BUILD/plain', [
      { key: 'diabetes', stage: 'recent_hypos' },
    ]);
    expect(Math.max(...week.map((s) => s.durationMin))).toBeLessThanOrEqual(45);
  });

  it('puts no effort in the long outing while a doctor’s word is owed', () => {
    const race = {
      goal: { date: '2026-10-11', discipline: 'RUN' as const, runM: 42_195 },
    };
    for (const id of ['runner/elite/BUILD/plain', 'runner/elite/PEAK/plain']) {
      const week = weekWith(id, [{ key: 'cardiovascular', stage: 'not_cleared' }], race);
      const hard = JSON.stringify(week.map((s) => s.endurancePrescription));
      expect(hard).not.toMatch(/TEMPO|THRESHOLD|VO2MAX/);
    }
  });

  it('builds a week for every condition a runner who also rides can declare', () => {
    for (const { key, stages } of HEALTH_GROUND_CATALOG) {
      for (const { id } of stages) {
        const week = weekWith('run+bike/intermediate/BASE/plain', [{ key, stage: id }]);
        expect(week.length, `${key}/${id}`).toBeGreaterThan(0);
      }
    }
  });
});

describe('a warning sign after a session', () => {
  it('stops the week, says why, and offers to take out what is planned', () => {
    const base = workflow('triathlete/advanced/BUILD/plain');
    const input = { ...base, gate: { ...base.gate, healthStopped: true } };
    expect(buildWeek(input).sessions).toEqual([]);
    expect(emptyWeekReason(input.gate, 'fr')).toMatch(/signe d’alerte.*médecin/);
    const planned = [
      {
        id: 'a',
        date: '2026-07-21',
        type: 'RUN',
        intensity: 'THRESHOLD',
        durationMin: 50,
        brick: false,
      },
    ];
    expect(adjustWeek(input, planned).changes).toHaveLength(1);
  });
});

describe('a strong pain', () => {
  const pain = (bodyRegion: string, severity: number, functionalImpact: string | null = null) => ({
    title: `Douleur ${bodyRegion}`,
    label: `Douleur ${bodyRegion}`,
    bodyRegion,
    type: 'PAIN',
    status: 'ACTIVE',
    severity,
    functionalImpact,
    functionalCapacity: severity > 6 ? 'UNABLE' : severity > 3 ? 'LIMITED' : 'REDUCED',
    affectsTraining: true,
    side: 'LEFT',
  });
  const week = (id: string, ...zones: ReturnType<typeof pain>[]) => {
    const base = workflow(id);
    const gate = {
      ...base.gate,
      trainingZones: zones,
      physicalHealth: physicalHealthData({ conditions: zones as never }),
    } as GateContext;
    return buildWeek({ ...base, gate }).sessions;
  };

  it('leaves the sports that spare it, easy, from five to seven', () => {
    for (const severity of [5, 6, 7]) {
      const sessions = week('triathlete/advanced/BUILD/plain', pain('Genou', severity));
      const outings = sessions.filter((s) => s.type !== 'STRENGTH');
      expect(new Set(outings.map((s) => s.type)), `${severity}`).toEqual(new Set(['SWIM']));
      expect(outings.every((s) => ['ENDURANCE', 'RECOVERY'].includes(s.intensity))).toBe(true);
      expect(outings[0].rationale).toMatch(/Arrête si la douleur monte/);
    }
  });

  it('keeps the runner whose only sport loads it on range work', () => {
    const sessions = week('runner/advanced/BUILD/plain', pain('Genou', 6));
    expect(sessions.length).toBeGreaterThan(0);
    expect(sessions.every((s) => s.type === 'STRENGTH')).toBe(true);
  });

  it('stops everything from eight, or once it made the athlete stop', () => {
    expect(week('triathlete/advanced/BUILD/plain', pain('Genou', 8))).toEqual([]);
    expect(week('triathlete/advanced/BUILD/plain', pain('Genou', 6, 'STOPPED'))).toEqual([]);
  });

  it('stops everything for a place the catalogue does not know', () => {
    expect(week('triathlete/advanced/BUILD/plain', pain('Quelque part', 6))).toEqual([]);
  });

  it('leaves a triathlete range work when legs and shoulders both hurt', () => {
    const sessions = week('triathlete/advanced/BUILD/plain', pain('Genou', 6), pain('Épaule', 6));
    expect(sessions.length).toBeGreaterThan(0);
    expect(sessions.every((s) => s.type === 'STRENGTH')).toBe(true);
  });
});

describe('a figure to reach', () => {
  const goal = (title: string) =>
    [{ kind: 'METRIC', achieved: false, title, metricKey: null }] as never;

  it('is read from the goal onboarding saves', () => {
    expect(figureSportOf(goal('100 m nage libre'))).toBe('SWIM');
    expect(figureSportOf(goal('FTP'))).toBe('BIKE');
    expect(figureSportOf(goal('VMA'))).toBe('RUN');
    expect(figureSportOf(goal('Développé couché'))).toBe('STRENGTH');
    expect(figureSportOf(goal('Lire plus'))).toBeNull();
  });

  it('puts more of its sport in the week', () => {
    const minutes = (figureSport: 'SWIM' | null) =>
      weekWith('triathlete/advanced/BUILD/plain', [], { figureSport })
        .filter((s) => s.type === 'SWIM')
        .reduce((sum, s) => sum + s.durationMin, 0);
    expect(minutes('SWIM')).toBeGreaterThan(minutes(null));
  });
});

describe('an empty week', () => {
  it('names the zone that stops it', () => {
    const zone = {
      title: 'Blessure fessier',
      bodyRegion: 'Fessier',
      type: 'INJURY',
      status: 'ACTIVE',
      severity: 10,
      functionalCapacity: 'UNABLE',
      affectsTraining: true,
      side: 'BILATERAL',
    };
    const gate = {
      ...workflow('triathlete/novice/no-phase/plain').gate,
      trainingZones: [zone],
      physicalHealth: physicalHealthData({ conditions: [zone] as never }),
    };
    expect(emptyWeekReason(gate as never, 'fr')).toMatch(/^Blessure fessier \(10\/10\)/);
  });

  it('says when no free day holds a session', () => {
    expect(emptyWeekReason(workflow('runner/novice/no-phase/plain').gate, 'fr')).toMatch(/jours/);
  });
});
