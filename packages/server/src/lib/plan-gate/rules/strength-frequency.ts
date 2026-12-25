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

/** Past the base, one session keeps the strength built in it; the race's own week lifts nothing. */
const TARGET_BY_PHASE: Partial<Record<string, number>> = {
  BUILD: LIGHT_WEEK_STRENGTH_TARGET,
  PEAK: LIGHT_WEEK_STRENGTH_TARGET,
  TAPER: LIGHT_WEEK_STRENGTH_TARGET,
  RACE: 0,
};

/**
 * A generated week must carry the strength dose that protects tendons (ADR-112):
 * two structured sessions in the base, one past it, none in the race week (ADR-233). Mobility fillers do not count.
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
    const target = (phase && TARGET_BY_PHASE[phase]) ?? WEEKLY_STRENGTH_TARGET;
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
