import { judgedWeeks, weekKeyOf, weeklyCounts } from '@sharpit/server/lib/plan-gate/week-key';
import { enduranceActivityTypesForPracticed } from '@sharpit/app/lib/practiced-sports';
import {
  isStructuredStrengthSession,
  LIGHT_WEEK_STRENGTH_TARGET,
  WEEKLY_STRENGTH_TARGET,
} from '@sharpit/server/lib/planned-session/strength/strength-session-template';
import type {
  GateContext,
  GateProposal,
  PlanLevelGateRule,
  RuleFinding,
} from '@sharpit/app/lib/plan-gate/types';

/** A week the window barely touches is not the generator's to fill. */
const LIGHT_PHASES = new Set(['TAPER', 'RACE']);

/**
 * A generated week must carry the strength dose that protects tendons (ADR-112):
 * two structured sessions, one in a taper or race week. Mobility fillers do not count.
 */
export const strengthFrequencyRule: PlanLevelGateRule = (
  context: GateContext,
  proposals: readonly GateProposal[],
): RuleFinding[] => {
  if (
    !context.planWindow ||
    context.fatigueTrainingCapacity === 'REST_ONLY' ||
    enduranceActivityTypesForPracticed(context.practicedSports).length === 0
  ) {
    return [];
  }

  const counts = weeklyCounts(
    context,
    proposals,
    (s) => s.type === 'STRENGTH' && isStructuredStrengthSession(s.durationMin),
  );
  const findings: RuleFinding[] = [];
  for (const key of judgedWeeks(context.planWindow)) {
    const phase = context.planWeeks.find((w) => weekKeyOf(w.weekStart) === key)?.phase;
    const target =
      phase && LIGHT_PHASES.has(phase) ? LIGHT_WEEK_STRENGTH_TARGET : WEEKLY_STRENGTH_TARGET;
    const count = counts.get(key) ?? 0;
    if (count < target) {
      findings.push({
        ruleCode: 'STRENGTH_DOSE_LOW',
        severity: 'WARNING',
        rationale: `Semaine du ${key} : ${count} séance(s) de renfo structurée(s) pour ${target} attendue(s). Le renfo protège les tendons ; une mobilité courte ne le remplace pas.`,
        evidenceRefs: ['planWindow', 'proposal.type', 'proposal.durationMin'],
      });
    }
  }
  return findings;
};
