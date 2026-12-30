import { isSet } from '@sharpit/shared/value';
import {
  longestOn,
  transitionOn,
  type TransitionWindow,
} from '@sharpit/app/lib/plan-gate/transition';
import type {
  GateContext,
  GateProposal,
  PlanGateRule,
  RuleFinding,
} from '@sharpit/app/lib/plan-gate/types';
import { PLAN_GATE_HIGH_INTENSITY } from '@sharpit/server/lib/plan-gate/high-intensity';

const AFTER = {
  RACE: {
    run: 'Ta course est encore dans les jambes : pas de course à pied ce jour-là.',
    long: 'Ta course est encore dans les jambes : pas de séance longue ce jour-là.',
    hard: 'Ta course est encore dans les jambes : la séance passe en endurance.',
  },
  ILLNESS: {
    run: 'Tu sors de maladie : pas de course à pied ce jour-là.',
    long: 'Tu sors de maladie : pas de séance longue ce jour-là.',
    hard: 'Tu sors de maladie : la séance passe en endurance.',
  },
} satisfies Record<TransitionWindow['kind'], unknown>;

/** ADR-250: the days after a race or an illness hold nothing hard nor long, and first no running. */
function transitionFindings(context: GateContext, proposal: GateProposal): RuleFinding[] {
  const window = transitionOn(context.transitions, proposal.date);
  if (!window) {
    return [];
  }
  const finding = {
    ruleCode: 'TRANSITION_EASY',
    severity: 'REJECTED' as const,
    evidenceRefs: ['transitions', 'proposal.date'],
  };
  if (window.noRun && proposal.type === 'RUN') {
    return [{ ...finding, rationale: AFTER[window.kind].run }];
  }
  if ((proposal.durationMin ?? 0) > longestOn(window, proposal.type)) {
    return [{ ...finding, rationale: AFTER[window.kind].long }];
  }
  if (!isSet(proposal.intensity) || !PLAN_GATE_HIGH_INTENSITY.has(proposal.intensity)) {
    return [];
  }
  return [
    {
      ...finding,
      rationale: AFTER[window.kind].hard,
      saferAlternative: {
        ...proposal,
        intensity: 'ENDURANCE',
        load: isSet(proposal.load) ? Math.round(proposal.load * 0.6) : null,
      },
    },
  ];
}

/**
 * ADR-199: sick or paused until a date, the athlete has no session up to that date. With no end
 * said, or injured, they may still ask for a week: it then holds no hard session.
 */
function statusFindings(context: GateContext, proposal: GateProposal): RuleFinding[] {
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
}

export const activityStatusRule: PlanGateRule = (context, proposal) => {
  const declared = statusFindings(context, proposal);
  return declared.length > 0 ? declared : transitionFindings(context, proposal);
};
