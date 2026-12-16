import { describe, expect, it } from 'vitest';
import type { GateProposal, GateRestriction } from '@sharpit/app/lib/plan-gate/types';
import { evaluatePlan } from '../evaluate-plan';
import { offerSessions } from '../lighter-version';
import { baseContext, baseProposal, decisionState } from '../test-fixtures';
import { activityStatusRule } from './activity-status';
import { declaredWindowRule } from './declared-window';

/** The athlete's own December (2026-12-16): the week that planned a ride and a swim at Angers. */
const ROTTERDAM: GateRestriction = {
  label: null,
  locationLabel: 'Rotterdam',
  startDate: new Date('2026-12-19T00:00:00.000Z'),
  endDate: new Date('2026-12-19T00:00:00.000Z'),
  trainingConstraint: 'NONE',
  allowedDisciplines: [],
};
const ANGERS: GateRestriction = {
  label: null,
  locationLabel: 'Angers',
  startDate: new Date('2026-12-21T00:00:00.000Z'),
  endDate: new Date('2026-12-27T00:00:00.000Z'),
  trainingConstraint: 'FULL',
  allowedDisciplines: ['RUN', 'STRENGTH', 'MOBILITY'],
};
const context = baseContext({
  now: new Date('2026-12-16T10:00:00.000Z'),
  trainingDayId: '2026-12-16',
  decision: decisionState({ trainingDayId: '2026-12-16' } as never),
  restrictions: [ROTTERDAM, ANGERS],
});
const on = (date: string, type: GateProposal['type'], extra: Partial<GateProposal> = {}) =>
  baseProposal({ date, type, ...extra });

describe('declared windows', () => {
  it('takes the ride and the swim out of a trip declared without them', () => {
    const proposals = [
      on('2026-12-18', 'BIKE'),
      on('2026-12-19', 'RUN'),
      on('2026-12-21', 'BIKE'),
      on('2026-12-22', 'RUN'),
      on('2026-12-23', 'SWIM'),
      on('2026-12-27', 'BIKE'),
      on('2026-12-28', 'BIKE'),
    ];
    const gate = evaluatePlan(context, proposals);
    const { offered } = offerSessions(context, gate);
    expect(offered.map(({ proposal }) => `${proposal.date} ${proposal.type}`)).toEqual([
      '2026-12-18 BIKE',
      '2026-12-22 RUN',
      '2026-12-28 BIKE',
    ]);
    expect(gate.sessions[2].findings[0].rationale).toBe(
      'Angers : tu as déclaré seulement Course, Musculation / renfo, Mobilité / étirements.',
    );
  });

  it('holds for a change of the plan as for a new session', () => {
    const change = on('2026-12-23', 'SWIM', { action: 'MODIFY', sessionId: 'p1' });
    expect(declaredWindowRule(context, change)[0]?.severity).toBe('REJECTED');
  });

  it('lets only mobility through a mobility-only period', () => {
    const mobility = baseContext({
      restrictions: [{ ...ANGERS, trainingConstraint: 'MOBILITY_ONLY', allowedDisciplines: [] }],
    });
    const strength = (intent: 'MOBILITY' | 'MAX_STRENGTH') =>
      on('2026-12-22', 'STRENGTH', {
        strengthPrescription: { sets: [{ exercise: 'x', sets: 3, reps: 5, intent }] } as never,
      });
    expect(declaredWindowRule(mobility, strength('MOBILITY'))).toEqual([]);
    expect(declaredWindowRule(mobility, strength('MAX_STRENGTH'))[0]?.severity).toBe('REJECTED');
    expect(declaredWindowRule(mobility, on('2026-12-22', 'RUN'))[0]?.severity).toBe('REJECTED');
  });

  it('turns a hard session into an easy one in a lighter period', () => {
    const light = baseContext({
      restrictions: [{ ...ANGERS, trainingConstraint: 'REDUCED', allowedDisciplines: [] }],
      decision: context.decision,
    });
    const hard = on('2026-12-22', 'RUN', { intensity: 'VO2MAX', load: 100 });
    const { offered } = offerSessions(light, evaluatePlan(light, [hard]));
    expect(offered[0]).toMatchObject({
      lightened: true,
      proposal: { intensity: 'ENDURANCE', load: 60 },
    });
  });
});

describe('activity status', () => {
  const withStatus = (status: 'sick' | 'paused' | 'injured', untilDate: string | null) =>
    baseContext({ activityStatus: { status, untilDate } });

  it('leaves no session before the date the athlete is sick or paused until', () => {
    const sick = withStatus('sick', '2026-12-20');
    expect(activityStatusRule(sick, on('2026-12-20', 'RUN'))[0]?.severity).toBe('REJECTED');
    expect(activityStatusRule(sick, on('2026-12-21', 'RUN'))).toEqual([]);
  });

  it('keeps easy work and takes out the hard one with no end said, or injured', () => {
    for (const declared of [withStatus('sick', null), withStatus('injured', '2026-12-31')]) {
      expect(activityStatusRule(declared, on('2026-12-22', 'RUN'))).toEqual([]);
      const hard = on('2026-12-22', 'RUN', { intensity: 'THRESHOLD' });
      expect(activityStatusRule(declared, hard)[0]?.saferAlternative?.intensity).toBe('ENDURANCE');
    }
  });
});

describe('what the athlete declared for a day is said on the session', () => {
  it('shows the hours, the free days and the sport of the day on the session they are about', () => {
    const week = baseContext({
      decision: context.decision,
      planWindow: { start: new Date('2026-12-21T00:00:00'), days: 7 },
      declaredWeekdays: [1, 3],
      declaredWeek: {
        version: 1,
        targetSessionsPerWeek: null,
        availableWeekdays: [1, 3],
        latestEnd: '20:00',
        days: { '3': { sports: ['SWIM'] } },
      },
      now: context.now,
    });
    const gate = evaluatePlan(week, [
      on('2026-12-21', 'RUN', { startTime: '19:30' }),
      on('2026-12-22', 'RUN'),
      on('2026-12-23', 'RUN'),
    ]);
    expect(gate.sessions.map((session) => session.findings[0]?.rationale)).toEqual([
      '19:30 est hors des horaires que tu as déclarés.',
      'Tu n’as pas déclaré ce jour comme libre.',
      'Tu gardes plutôt ce jour pour Natation.',
    ]);
  });
});
