import { ACWR_THRESHOLDS } from '@sharpit/server/lib/training/load/training-load';
import { trainingLoadAt, weekKeyOf } from '@sharpit/server/lib/plan-gate/week-key';
import { coldStartWeeklyLoad } from '@sharpit/app/lib/plan-gate/cold-start';
import type {
  GateContext,
  GateProposal,
  PlanLevelGateRule,
  RuleFinding,
} from '@sharpit/app/lib/plan-gate/types';

export const WEEKLY_TARGET_TOLERANCE = 1.1;
/** A race week always holds a short session of each sport of the race (ADR-250), about this much. */
export const RACE_WEEK_LEAST = 70;

function accumulateProposalLoads(
  proposals: readonly GateProposal[],
  loadByWeek: Map<string, number>,
): void {
  for (const p of proposals) {
    if (p.action !== 'ADD' && p.action !== 'MODIFY') {
      continue;
    }
    const key = weekKeyOf(new Date(`${p.date}T00:00:00`));
    loadByWeek.set(key, (loadByWeek.get(key) ?? 0) + (p.load ?? 0));
  }
}

function accumulateExistingLoads(
  context: GateContext,
  proposals: readonly GateProposal[],
  loadByWeek: Map<string, number>,
): void {
  const modifiedIds = new Set(
    proposals.filter((p) => p.action === 'MODIFY' && p.sessionId).map((p) => p.sessionId),
  );
  for (const session of context.existingSessions) {
    if (modifiedIds.has(session.id)) {
      continue;
    }
    const key = weekKeyOf(session.date);
    if (loadByWeek.has(key)) {
      loadByWeek.set(key, (loadByWeek.get(key) ?? 0) + (session.load ?? 0));
    }
  }
}

function weeklyLoadFinding(
  key: string,
  projectedLoad: number,
  planWeek: GateContext['planWeeks'][number] | undefined,
): RuleFinding {
  return {
    ruleCode: 'WEEKLY_LOAD_EXCEEDED',
    severity: 'WARNING',
    rationale: planWeek
      ? `Charge projetée pour la semaine du ${key} (~${Math.round(projectedLoad)} TSS) dépasse la cible du plan (${planWeek.targetLoad} TSS) de plus de 10%.`
      : `Charge projetée pour la semaine du ${key} (~${Math.round(projectedLoad)} TSS) dépasse largement la charge que l'athlète tolère aujourd'hui.`,
    evidenceRefs: planWeek
      ? [`planWeeks[weekStart=${key}].targetLoad`]
      : ['trainingLoad.weeklyLoad', 'ACWR_THRESHOLDS.OVERLOAD_MODERATE'],
  };
}

/** What the recent load tolerates; with no history at all, what a first week may carry. */
function toleratedCeiling(context: GateContext, weekStart: Date): number {
  const recent =
    trainingLoadAt(context.dailyTrainingStress, weekStart).weeklyLoad *
    ACWR_THRESHOLDS.OVERLOAD_MODERATE;
  if (recent > 0 || context.declaredSessionsPerWeek === undefined) {
    return recent;
  }
  return coldStartWeeklyLoad(context.declaredSessionsPerWeek) * WEEKLY_TARGET_TOLERANCE;
}

export const weeklyLoadRule: PlanLevelGateRule = (
  context: GateContext,
  proposals: readonly GateProposal[],
): RuleFinding[] => {
  const loadByWeek = new Map<string, number>();
  accumulateProposalLoads(proposals, loadByWeek);
  accumulateExistingLoads(context, proposals, loadByWeek);

  const findings: RuleFinding[] = [];
  for (const [key, projectedLoad] of loadByWeek) {
    const weekStart = new Date(`${key}T00:00:00`);
    const planWeek = context.planWeeks.find((w) => weekKeyOf(w.weekStart) === key);
    const ceiling = planWeek
      ? Math.max(
          planWeek.targetLoad * WEEKLY_TARGET_TOLERANCE,
          planWeek.phase === 'RACE' ? RACE_WEEK_LEAST : 0,
        )
      : toleratedCeiling(context, weekStart);

    if (ceiling > 0 && projectedLoad > ceiling) {
      findings.push(weeklyLoadFinding(key, projectedLoad, planWeek));
    }
  }

  return findings;
};
