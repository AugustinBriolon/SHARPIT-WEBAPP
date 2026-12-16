import { isSet } from '@sharpit/shared/value';
import type { PlanGateRule } from '@sharpit/app/lib/plan-gate/types';
import { PLAN_GATE_HIGH_INTENSITY } from '@sharpit/server/lib/plan-gate/high-intensity';

/**
 * ADR-199: sick or paused until a date, the athlete has no session up to that date. With no end
 * said, or injured, they may still ask for a week: it then holds no hard session.
 */
export const activityStatusRule: PlanGateRule = (context, proposal) => {
  const declared = context.activityStatus;
  if (!declared || declared.status === 'active') {
    return [];
  }
  const { status, untilDate } = declared;
  if (untilDate && proposal.date > untilDate) {
    return [];
  }
  if (untilDate && status !== 'injured') {
    return [
      {
        ruleCode: 'ACTIVITY_STATUS_REST',
        severity: 'REJECTED',
        rationale: 'Ton statut du moment demande du repos ce jour-là.',
        evidenceRefs: ['activityStatus', 'proposal.date'],
      },
    ];
  }
  if (!isSet(proposal.intensity) || !PLAN_GATE_HIGH_INTENSITY.has(proposal.intensity)) {
    return [];
  }
  return [
    {
      ruleCode: 'ACTIVITY_STATUS_LIGHT',
      severity: 'REJECTED',
      rationale: 'Ton statut du moment exclut l’intensité : la séance passe en endurance.',
      evidenceRefs: ['activityStatus', 'proposal.intensity'],
      saferAlternative: {
        ...proposal,
        intensity: 'ENDURANCE',
        load: isSet(proposal.load) ? Math.round(proposal.load * 0.6) : null,
      },
    },
  ];
};
