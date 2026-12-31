import { describe, expect, it } from 'vitest';
import type { ZoneCondition } from '@sharpit/app/lib/physical-health/sensitive-zones';
import { normalizeCoachStrengthPrescription } from '@sharpit/app/lib/planned-session/strength/strength-prescription';
import { coachPlanSchema } from '@sharpit/app/lib/validators/coach';
import { baseContext, decisionState } from '@sharpit/server/lib/plan-gate/test-fixtures';
import { programmeSets, withProgrammes } from './programme-sets';
import { mobilitySession } from './session-library';
import { buildWeek } from './week-engine';

const NOW = new Date('2026-12-25T18:00:00Z');
const zone = (overrides: Partial<ZoneCondition> = {}): ZoneCondition => ({
  category: 'PAIN',
  status: 'ACTIVE',
  title: 'Nerf sciatique',
  bodyPart: 'Ischio',
  severity: 1,
  affectsTraining: true,
  programmeId: 'sciatica',
  programmeStartedAt: NOW,
  ...overrides,
});
const duckFeet = zone({
  category: 'POSTURE',
  title: 'Pied en canard',
  bodyPart: 'Pied',
  severity: 4,
  programmeId: 'out-toeing',
});
const names = (zones: ZoneCondition[], role: 'strength' | 'mobility' = 'strength') =>
  programmeSets(zones, { role, now: NOW, locale: 'fr', gear: null }).map(
    ({ exercise }) => exercise,
  );

describe('programmeSets', () => {
  it('gives the followed programme its place, and nothing to a zone without one', () => {
    expect(names([zone()])).toEqual(['Bascule du bassin', 'Sphinx']);
    expect(names([zone({ programmeId: null })])).toEqual([]);
  });

  it('keeps a session the athlete’s own: three exercises for all their zones', () => {
    const both = names([zone({ status: 'MONITORING' }), duckFeet]);
    expect(both.length).toBeGreaterThan(2);
    expect(both.length).toBeLessThanOrEqual(3);
  });

  it('exercises neither a zone too sore, nor one closed, nor a bone to be seen', () => {
    expect(names([zone({ severity: 7 })])).toEqual([]);
    expect(names([zone({ status: 'RESOLVED' })])).toEqual([]);
    expect(names([zone({ programmeId: 'bone-stress' })])).toEqual([]);
  });

  it('leaves out what loads another zone being protected', () => {
    const soreBack = zone({ title: 'Dos', bodyPart: 'Dos', severity: 8, programmeId: null });
    expect(names([zone(), soreBack])).not.toContain('Sphinx');
  });

  it('takes the place of stretches rather than lengthening the session', () => {
    const base = mobilitySession('hips');
    const added = programmeSets([zone()], { role: 'mobility', now: NOW, locale: 'fr', gear: null });
    const session = withProgrammes(base, added);
    expect(session).toHaveLength(base.length);
    expect(session.slice(-added.length)).toEqual(added);
  });
});

describe('a week with a programme', () => {
  it('stores its exercises by id, cue and side kept', () => {
    const week = buildWeek({
      start: new Date(2026, 6, 20),
      days: 7,
      gate: {
        ...baseContext({
          decision: decisionState(),
          dailyTrainingStress: Array.from({ length: 35 }, (_, i) => ({
            date: new Date(2026, 5, 15 + i),
            load: 50,
          })),
        }),
        trainingZones: [zone({ programmeStartedAt: new Date(2026, 6, 20) })],
      },
      targetLoad: null,
      phase: 'BUILD',
      races: [],
      history: [],
      locale: 'fr',
    });
    const sessions = week.sessions.flatMap(
      ({ strengthPrescription }) => strengthPrescription ?? [],
    );
    expect(sessions.length).toBeGreaterThan(0);
    const strength = coachPlanSchema.shape.sessions.element.shape.strengthPrescription;
    for (const prescription of sessions) {
      const stored = normalizeCoachStrengthPrescription(strength.parse(prescription) ?? null);
      expect(stored?.sets.find(({ exercise }) => exercise === 'Bascule du bassin')).toMatchObject({
        exerciseCatalogId: '3147',
        notes: expect.stringContaining('genoux pliés'),
      });
    }
  });
});
