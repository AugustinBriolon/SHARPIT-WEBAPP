import { describe, expect, it } from 'vitest';
import { athleteLevel, effortFor, LEVEL_RULES } from './coach-knowledge';
import { allWorkflows, judge } from './workflow-matrix';

/**
 * Every coaching workflow holds (ADR-207): sports × levels × phases × situations, each week safe,
 * sound and right for its athlete. A failure names the workflow and the expectation it broke.
 */
describe('every coaching workflow', () => {
  const workflows = allWorkflows();

  it('covers eight sport profiles, four levels, six phases and sixteen situations', () => {
    expect(workflows).toHaveLength(8 * 4 * 6 * 16);
  });

  it('passes every expectation on every workflow', () => {
    const failing = workflows.flatMap((workflow) => {
      const { failures } = judge(workflow);
      return failures.map((failure) => `${workflow.id} — ${failure}`);
    });
    expect(failing).toEqual([]);
  });
});

describe('the athlete level', () => {
  it('rises with the load carried over four weeks', () => {
    const at = (load: number) =>
      athleteLevel({ chronicWeeklyLoad: load, hasThresholds: true, wantedIntensity: null });
    expect([0, 59, 60, 199, 200, 449, 450, 900].map(at)).toEqual([
      'novice',
      'novice',
      'intermediate',
      'intermediate',
      'advanced',
      'advanced',
      'elite',
      'elite',
    ]);
  });

  it('does not take an experienced athlete with no history for a beginner', () => {
    const cold = { chronicWeeklyLoad: 0, hasThresholds: true };
    expect(athleteLevel({ ...cold, wantedIntensity: 'hard' })).toBe('intermediate');
    expect(athleteLevel({ ...cold, wantedIntensity: 'easy' })).toBe('novice');
    expect(athleteLevel({ ...cold, hasThresholds: false, wantedIntensity: 'max' })).toBe('novice');
  });

  it('gives each level the efforts and doses it can take', () => {
    expect(effortFor('novice', 'VO2MAX')).toBe('TEMPO');
    expect(effortFor('intermediate', 'VO2MAX')).toBe('THRESHOLD');
    expect(effortFor('elite', 'VO2MAX')).toBe('VO2MAX');
    const levels = ['novice', 'intermediate', 'advanced', 'elite'] as const;
    for (const effort of ['TEMPO', 'THRESHOLD', 'VO2MAX'] as const) {
      const ceilings = levels.map((level) => LEVEL_RULES[level].dose[effort][1]);
      expect(ceilings).toEqual([...ceilings].sort((a, b) => a - b));
    }
  });
});
