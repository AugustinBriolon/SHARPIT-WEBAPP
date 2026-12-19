import { addDays, format } from 'date-fns';
import { describe, expect, it } from 'vitest';
import type { GateProposal } from '@sharpit/app/lib/plan-gate/types';
import { evaluatePlan } from '@sharpit/server/lib/plan-gate/evaluate-plan';
import { auditWeeks } from './coach-audit';
import { buildWeek } from './week-engine';
import { drawWeek } from './week-engine.properties.fixtures';

/** The expert-coach audit as a floor in CI (ADR-205): health never slips, the rest stays at 99 %. */
const WEEKS = Number(process.env.AUDIT_WEEKS ?? 1000);

const audited = Array.from({ length: WEEKS }, (_, i) => {
  const { input } = drawWeek(i + 1);
  const week = buildWeek(input);
  const proposals: GateProposal[] = week.sessions.map((s) => ({
    sessionId: null,
    action: 'ADD',
    date: format(addDays(input.start, s.dayOffset), 'yyyy-MM-dd'),
    startTime: s.startTime,
    type: s.type,
    intensity: s.intensity,
    durationMin: s.durationMin,
    load: s.load,
    title: s.title,
    rationale: s.rationale,
    strengthPrescription: s.strengthPrescription ?? null,
    endurancePrescription: s.endurancePrescription ?? null,
  }));
  const gate = evaluatePlan(
    { ...input.gate, planWindow: { start: input.start, days: input.days } },
    proposals,
  );
  return { id: `seed-${i + 1}`, input, week, gate };
});
const scores = auditWeeks(audited);

describe(`the coach audit on ${WEEKS} drawn athletes`, () => {
  it.each([
    'no-health-confirmation',
    'no-intensity-on-pain',
    'easy-is-easy',
    'warm-up-and-cool-down',
  ])('%s holds on every week', (id) => {
    expect(scores.find((s) => s.id === id)?.failing).toEqual([]);
  });

  it('passes 99 % of every judgment', () => {
    const applied = scores.reduce((sum, s) => sum + s.pass + s.fail, 0);
    const passed = scores.reduce((sum, s) => sum + s.pass, 0);
    expect(passed / applied).toBeGreaterThanOrEqual(0.99);
  });
});
