import { startOfDay } from 'date-fns';
import type {
  GateContext,
  GateProposal,
  PlanGateRule,
  RuleFinding,
} from '@sharpit/app/lib/plan-gate/types';
import { isSet } from '@sharpit/shared/value';
import { PLAN_GATE_HIGH_INTENSITY } from '@sharpit/server/lib/plan-gate/high-intensity';

const HIGH_INTENSITY = PLAN_GATE_HIGH_INTENSITY;

function dayNumber(date: Date): number {
  return Math.round(startOfDay(date).getTime() / 86_400_000);
}

/** Warns when a hard session stands on the same day as another, or the day before or after it. */
export const recoverySpacingRule: PlanGateRule = (
  context: GateContext,
  proposal: GateProposal,
  others: readonly GateProposal[] = [],
): RuleFinding[] => {
  const isHard = (intensity: GateProposal['intensity'] | undefined) =>
    isSet(intensity) && HIGH_INTENSITY.has(intensity);
  if (!isHard(proposal.intensity)) {
    return [];
  }
  const day = dayNumber(new Date(`${proposal.date}T00:00:00`));
  const replaced = new Set(others.map((other) => other.sessionId));
  const hardDays = [
    ...context.existingSessions
      .filter((session) => session.id !== proposal.sessionId && !replaced.has(session.id))
      .map((session) => ({ date: session.date, intensity: session.intensity })),
    ...others.map((other) => ({
      date: new Date(`${other.date}T00:00:00`),
      intensity: other.intensity,
    })),
  ].filter((session) => isHard(session.intensity));

  return hardDays.some((session) => Math.abs(dayNumber(session.date) - day) <= 1)
    ? [
        {
          ruleCode: 'INSUFFICIENT_RECOVERY_SPACING',
          severity: 'WARNING',
          rationale: 'Une autre séance dure tombe à un jour d’écart ou moins.',
          evidenceRefs: ['existingSessions', 'proposal.date'],
        },
      ]
    : [];
};
