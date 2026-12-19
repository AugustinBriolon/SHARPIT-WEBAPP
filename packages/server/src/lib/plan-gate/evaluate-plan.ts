import { decisionCompatibilityRule } from './rules/decision-compatibility';
import { isSet } from '@sharpit/shared/value';
import { physicalHealthRule } from './rules/physical-health';
import { declaredWindowRule } from './rules/declared-window';
import { activityStatusRule } from './rules/activity-status';
import { medicalClearanceRule } from './rules/medical-clearance';
import { malformedAndDuplicateRule } from './rules/malformed-and-duplicate';
import { completedConflictRule } from './rules/completed-conflict';
import { recoverySpacingRule } from './rules/recovery-spacing';
import { goalPhaseCoherenceRule } from './rules/goal-phase-coherence';
import { dataSufficiencyRule } from './rules/data-sufficiency';
import { calendarConflictRule } from './rules/calendar-conflict';
import { sensitiveZoneRule } from './rules/sensitive-zone';
import { strengthCompletenessRule, strengthLoadRule } from './rules/strength-completeness';
import { strengthFrequencyRule } from './rules/strength-frequency';
import { practicedSportsRule } from './rules/practiced-sports';
import { weeklyLoadRule } from './rules/weekly-load';
import { availabilityMatchRule } from './rules/availability-match';
import { structuredWeekRule } from './rules/structured-week';
import { intensityDistributionRule } from './rules/intensity-distribution';
import { zoneRampRule, zoneReturnIntensityRule } from './rules/zone-progression';
import type {
  GateContext,
  GateProposal,
  GateResult,
  GateSessionResult,
  GateStatus,
  PlanGateRule,
  PlanLevelGateRule,
  RuleFinding,
} from '@sharpit/app/lib/plan-gate/types';
import { GATE_STATUS_SEVERITY_ORDER } from '@sharpit/app/lib/plan-gate/types';

/** Fixed, declared order — deterministic for a given GateContext + proposal set. */
const RULES: readonly PlanGateRule[] = [
  malformedAndDuplicateRule,
  completedConflictRule,
  practicedSportsRule,
  declaredWindowRule,
  activityStatusRule,
  decisionCompatibilityRule,
  physicalHealthRule,
  medicalClearanceRule,
  recoverySpacingRule,
  goalPhaseCoherenceRule,
  dataSufficiencyRule,
  calendarConflictRule,
  strengthCompletenessRule,
  strengthLoadRule,
  sensitiveZoneRule,
  zoneReturnIntensityRule,
];

const PLAN_LEVEL_RULES: readonly PlanLevelGateRule[] = [
  weeklyLoadRule,
  availabilityMatchRule,
  structuredWeekRule,
  intensityDistributionRule,
  zoneRampRule,
  strengthFrequencyRule,
];

function worstStatus(findings: readonly RuleFinding[]): GateStatus {
  if (findings.length === 0) {
    return 'ACCEPTED';
  }
  let worst: GateStatus = 'ACCEPTED';
  for (const finding of findings) {
    if (
      GATE_STATUS_SEVERITY_ORDER.indexOf(finding.severity) <
      GATE_STATUS_SEVERITY_ORDER.indexOf(worst)
    ) {
      worst = finding.severity;
    }
  }
  return worst;
}

function evaluateProposal(
  context: GateContext,
  proposal: GateProposal,
  others: readonly GateProposal[],
  fromPlan: readonly RuleFinding[],
  rules: readonly PlanGateRule[] = RULES,
): GateSessionResult {
  const findings: RuleFinding[] = [];
  for (const rule of rules) {
    findings.push(...rule(context, proposal, others));
  }
  findings.push(...fromPlan);

  const status = worstStatus(findings);
  const requiredAssumptions = findings
    .map((f) => f.requiredAssumption)
    .filter((a): a is string => isSet(a));
  const saferAlternative =
    status === 'REJECTED'
      ? (findings.find((f) => f.saferAlternative)?.saferAlternative ?? null)
      : null;

  return {
    proposal,
    status,
    findings,
    requiredAssumptions,
    saferAlternative,
  };
}

/**
 * Pure orchestrator — no I/O. GateContext must already be fully built (see build-context.ts).
 * Runs deterministically: identical context + proposals always produce identical results.
 */
export function evaluatePlan(context: GateContext, proposals: readonly GateProposal[]): GateResult {
  const planLevelFindings = PLAN_LEVEL_RULES.flatMap((rule) => rule(context, proposals));
  const sessions = proposals.map((proposal, index) =>
    evaluateProposal(
      context,
      proposal,
      proposals.filter((_, other) => other !== index),
      planLevelFindings.filter((finding) => finding.proposalIndexes?.includes(index)),
    ),
  );

  return { sessions, planLevelFindings };
}

/**
 * The rules that can reject a session, in `RULES` order: the only ones that set a session's
 * status to REJECTED or offer its safer alternative (`invariant-proofs.test.ts` holds both).
 */
export const REJECTING_RULES: readonly PlanGateRule[] = [
  malformedAndDuplicateRule,
  completedConflictRule,
  practicedSportsRule,
  declaredWindowRule,
  activityStatusRule,
  decisionCompatibilityRule,
  physicalHealthRule,
  medicalClearanceRule,
];

/**
 * What the week engine reads while it builds (ADR-204): which sessions are rejected, with their
 * safer alternative, and whether the week passes its load. It decides exactly as `evaluatePlan`
 * would — every other rule only warns — at a third of the work. The final check of a week stays
 * `evaluatePlan`.
 */
export function evaluateForConstruction(
  context: GateContext,
  proposals: readonly GateProposal[],
): GateResult {
  const sessions = proposals.map((proposal, index) =>
    evaluateProposal(
      context,
      proposal,
      proposals.filter((_, other) => other !== index),
      [],
      REJECTING_RULES,
    ),
  );
  return { sessions, planLevelFindings: weeklyLoadRule(context, proposals) };
}
