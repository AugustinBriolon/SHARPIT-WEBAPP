import { addDays } from 'date-fns';
import { weekKeyOf } from '@sharpit/server/lib/plan-gate/week-key';
import { weekdayLabel, type Weekday } from '@sharpit/app/lib/training-availability/types';
import type {
  GateContext,
  GateProposal,
  PlanLevelGateRule,
  RuleFinding,
} from '@sharpit/app/lib/plan-gate/types';

/** A week the window barely touches is not the generator's to fill. */
const MIN_WINDOW_DAYS_IN_WEEK = 5;

function judgedWeeks(window: NonNullable<GateContext['planWindow']>): Set<string> {
  const daysByWeek = new Map<string, number>();
  for (let offset = 0; offset < window.days; offset++) {
    const key = weekKeyOf(addDays(window.start, offset));
    daysByWeek.set(key, (daysByWeek.get(key) ?? 0) + 1);
  }
  return new Set(
    [...daysByWeek].filter(([, days]) => days >= MIN_WINDOW_DAYS_IN_WEEK).map(([key]) => key),
  );
}

function sessionDate(date: string | Date): Date {
  return typeof date === 'string' ? new Date(`${date}T00:00:00`) : date;
}

/** ADD proposals plus existing rows the proposals do not supersede, keyed by week. */
function sessionCounts(
  context: GateContext,
  proposals: readonly GateProposal[],
): Map<string, number> {
  const counts = new Map<string, number>();
  const add = (date: Date) => counts.set(weekKeyOf(date), (counts.get(weekKeyOf(date)) ?? 0) + 1);
  const modifiedIds = new Set(proposals.map((p) => p.sessionId).filter(Boolean));

  for (const p of proposals) {
    add(sessionDate(p.date));
  }
  for (const s of context.existingSessions) {
    if (!modifiedIds.has(s.id)) {
      add(s.date);
    }
  }
  return counts;
}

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
    const counts = sessionCounts(context, proposals);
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
