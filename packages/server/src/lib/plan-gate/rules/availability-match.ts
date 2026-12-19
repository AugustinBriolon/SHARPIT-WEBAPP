import { judgedWeeks, weeklyCounts } from '@sharpit/server/lib/plan-gate/week-key';
import type { Weekday } from '@sharpit/app/lib/training-availability/types';
import type {
  GateContext,
  GateProposal,
  PlanLevelGateRule,
  RuleFinding,
} from '@sharpit/app/lib/plan-gate/types';

/** A week the window barely touches is not the generator's to fill. */
function sessionDate(date: string | Date): Date {
  return typeof date === 'string' ? new Date(`${date}T00:00:00`) : date;
}

/** ADD proposals plus existing rows the proposals do not supersede, keyed by week. */
/**
 * The athlete declared how many sessions and which weekdays — warn when the generated week
 * disagrees. Warning only: same severity as weekly-load; the athlete can keep the proposal.
 */
export const availabilityMatchRule: PlanLevelGateRule = (
  context: GateContext,
  proposals: readonly GateProposal[],
): RuleFinding[] => {
  if (!context.planWindow) {
    return [];
  }

  const findings: RuleFinding[] = [];
  const weeks = judgedWeeks(context.planWindow);
  const declared = context.declaredSessionsPerWeek;

  if (typeof declared === 'number' && declared > 0) {
    const counts = weeklyCounts(context, proposals);
    for (const key of weeks) {
      const count = counts.get(key) ?? 0;
      if (count !== declared) {
        findings.push({
          ruleCode: 'AVAILABILITY_SESSION_COUNT',
          severity: 'WARNING',
          rationale: `Semaine du ${key} : ${count} séance(s) pour ${declared} déclarée(s).`,
          evidenceRefs: ['declaredSessionsPerWeek', 'planWindow'],
        });
      }
    }
  }

  const weekdays = context.declaredWeekdays;
  if (weekdays && weekdays.length > 0) {
    const allowed = new Set(weekdays);
    for (const [index, p] of proposals.entries()) {
      const day = sessionDate(p.date).getDay() as Weekday;
      if (!allowed.has(day)) {
        findings.push({
          ruleCode: 'AVAILABILITY_WEEKDAY',
          severity: 'WARNING',
          rationale: 'Tu n’as pas déclaré ce jour comme libre.',
          evidenceRefs: ['declaredWeekdays', 'proposal.date'],
          proposalIndexes: [index],
        });
      }
    }
  }

  return findings;
};
