import { isSet } from '@sharpit/shared/value';
import { travelDisciplineLabels } from '@sharpit/app/lib/travel-context/disciplines';
import { travelRangesOverlap } from '@sharpit/app/lib/travel-context/overlap';
import type {
  GateProposal,
  GateRestriction,
  PlanGateRule,
  RuleFinding,
} from '@sharpit/app/lib/plan-gate/types';
import { PLAN_GATE_HIGH_INTENSITY } from '@sharpit/server/lib/plan-gate/high-intensity';
import {
  findTravelSessionViolation,
  permittedDisciplines,
} from '@sharpit/server/lib/travel-context/session-compatibility';

function windowName(window: GateRestriction): string {
  return window.label?.trim() || window.locationLabel?.trim() || 'cette période';
}

function forbiddenFinding(window: GateRestriction): RuleFinding {
  const permitted = permittedDisciplines(window);
  return {
    ruleCode: 'DECLARED_WINDOW_FORBIDS',
    severity: 'REJECTED',
    rationale:
      window.trainingConstraint === 'NONE' || !permitted
        ? `${windowName(window)} : tu as déclaré ne pas t’entraîner ce jour-là.`
        : `${windowName(window)} : tu as déclaré seulement ${travelDisciplineLabels(permitted).join(', ')}.`,
    evidenceRefs: ['restrictions', 'proposal.date', 'proposal.type'],
  };
}

function lightenedFinding(window: GateRestriction, proposal: GateProposal): RuleFinding {
  return {
    ruleCode: 'DECLARED_WINDOW_LIGHT',
    severity: 'REJECTED',
    rationale: `${windowName(window)} : tu as déclaré un entraînement allégé, la séance passe en endurance.`,
    evidenceRefs: ['restrictions', 'proposal.date', 'proposal.intensity'],
    saferAlternative: {
      ...proposal,
      intensity: 'ENDURANCE',
      load: isSet(proposal.load) ? Math.round(proposal.load * 0.6) : null,
    },
  };
}

/**
 * ADR-199: what the athlete declared for a day holds, whatever the coach wrote. A sport left out of
 * a trip, or a day without training, takes the session out; a lighter period takes the hard work
 * out of it. The coach is told all of it in its prompt: this is what holds when it does not listen.
 */
export const declaredWindowRule: PlanGateRule = (context, proposal) => {
  const onDay = { startDate: proposal.date, endDate: proposal.date };
  const windows = (context.restrictions ?? []).filter((window) =>
    travelRangesOverlap(window, onDay),
  );
  const session = {
    date: proposal.date,
    type: proposal.type,
    strengthIntents: proposal.strengthPrescription?.sets.map((set) => set.intent ?? null),
  };
  const forbidding = windows.find((window) => findTravelSessionViolation([window], session));
  if (forbidding) {
    return [forbiddenFinding(forbidding)];
  }
  const light = windows.find((window) => window.trainingConstraint === 'REDUCED');
  const isHard = isSet(proposal.intensity) && PLAN_GATE_HIGH_INTENSITY.has(proposal.intensity);
  return light && isHard ? [lightenedFinding(light, proposal)] : [];
};
