import type {
  GateContext,
  GateProposal,
  PlanGateRule,
  RuleFinding,
} from '@sharpit/app/lib/plan-gate/types';
import { isSet } from '@sharpit/shared/value';
import { PLAN_GATE_HIGH_INTENSITY } from '@sharpit/server/lib/plan-gate/high-intensity';

/** A sport the declared health rules out: no running with a vertebral fracture (ADR-241). */
function barredSport(context: GateContext, proposal: GateProposal): RuleFinding[] {
  const limits = context.healthLimits ?? {};
  const isOut =
    (proposal.type === 'RUN' && limits.noRun) ||
    (limits.noEndurance && ['RUN', 'BIKE', 'SWIM', 'HIKE'].includes(proposal.type ?? ''));
  return isOut
    ? [
        {
          ruleCode: 'HEALTH_SPORT_RULED_OUT',
          severity: 'REJECTED',
          rationale:
            'Le terrain de santé que tu as déclaré écarte ce sport pour l’instant. Mets-le à jour quand ça change.',
          evidenceRefs: ['healthGrounds[*].stage.limits'],
        },
      ]
    : [];
}

/**
 * ADR-124: while a declared health ground owes a medical go-ahead, nothing above easy endurance
 * is planned. The coach is told so in its prompt; this is what holds when it does not listen.
 */
export const medicalClearanceRule: PlanGateRule = (
  context: GateContext,
  proposal: GateProposal,
): RuleFinding[] => {
  if (context.healthStopped) {
    return [
      {
        ruleCode: 'HEALTH_WARNING_SIGN',
        severity: 'REJECTED',
        rationale:
          'Tu as signalé un signe d’alerte après une séance : pas de sport avant d’avoir vu un médecin.',
        evidenceRefs: ['healthGroundCheckins'],
      },
    ];
  }
  const barred = barredSport(context, proposal);
  if (barred.length > 0) {
    return barred;
  }
  if (!context.medicalClearanceOwed) {
    return [];
  }
  if (!isSet(proposal.intensity) || !PLAN_GATE_HIGH_INTENSITY.has(proposal.intensity)) {
    return [];
  }
  return [
    {
      ruleCode: 'MEDICAL_CLEARANCE_OWED',
      severity: 'REJECTED',
      rationale:
        'Un terrain de santé déclaré demande un avis médical : pas de séance au-delà de l’endurance tant que ce stade est déclaré.',
      evidenceRefs: ['healthGrounds[*].stage.needsClearance'],
      saferAlternative: {
        ...proposal,
        intensity: 'ENDURANCE',
        load: isSet(proposal.load) ? Math.round(proposal.load * 0.6) : null,
      },
    },
  ];
};
