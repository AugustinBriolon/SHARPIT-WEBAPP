import type {
  GateContext,
  GateProposal,
  PlanGateRule,
  RuleFinding,
} from '@sharpit/app/lib/plan-gate/types';
import { canLimitTraining } from '@sharpit/core/physical-health/types';
import { isSet } from '@sharpit/shared/value';
import {
  quietDeclaredZones,
  sameZone,
  sportZoneConflicts,
  zonesWithStrategy,
  type SensitiveZone,
  type ZoneCondition,
} from '@sharpit/app/lib/physical-health/sensitive-zones';
import { PLAN_GATE_HIGH_INTENSITY } from '@sharpit/server/lib/plan-gate/high-intensity';

const HIGH_INTENSITY = PLAN_GATE_HIGH_INTENSITY;

type PhysicalHealth = NonNullable<GateContext['physicalHealth']>;
type Capacity = PhysicalHealth['aggregateTrainingCapacity'];

const CAPACITY_ORDER: readonly Capacity[] = ['FULL', 'REDUCED', 'LIMITED', 'UNABLE'];
/** Same threshold as the snapshot's own block (core `buildPhysicalHealthSignals`). */
const BLOCKING_SEVERITY = 5;
/** From here a pain stops everything, wherever it is (ADR-242). */
const STOPPING_SEVERITY = 8;

type LimitingSignals = Pick<
  PhysicalHealth,
  'aggregateTrainingCapacity' | 'trainingBlockedByCondition'
> & {
  /** Zones that hurt too much to be loaded, not enough to stop the rest of the body. */
  spared: readonly SensitiveZone[];
};

/**
 * The zone a strong but local pain asks to spare (ADR-242): five to seven in ten, in a place the
 * catalogue knows, that has not made the athlete stop. Null: it stops everything, or nothing.
 */
function sparedZone(
  condition: PhysicalHealth['conditions'][number],
  declared: readonly ZoneCondition[] | null | undefined,
  now: Date | undefined,
): SensitiveZone | null {
  const said = declared?.find((zone) => sameZone(zone, condition));
  // The athlete's own figure can only make it stricter.
  const worst = Math.max(condition.severity, said?.severity ?? 0);
  // Under seven, « unable » is an assessment, not a reading of the figure: it stands.
  const isAssessedUnable = condition.functionalCapacity === 'UNABLE' && condition.severity <= 6;
  if (
    condition.severity < BLOCKING_SEVERITY ||
    worst >= STOPPING_SEVERITY ||
    said?.functionalImpact === 'STOPPED' ||
    isAssessedUnable
  ) {
    return null;
  }
  const [zone] = zonesWithStrategy([condition], ['protect', 'progressive'], now);
  return zone && zone.groups.length > 0 ? zone : null;
}

/**
 * Capacity and block as the Gate reads them: the snapshot's aggregation (worst capacity of the
 * active conditions), run again without the zones the athlete declared quiet. A snapshot that
 * lists no condition keeps its aggregate.
 */
export function limitingSignals(
  physicalHealth: PhysicalHealth,
  declared?: readonly ZoneCondition[] | null,
  now?: Date,
): LimitingSignals {
  if (physicalHealth.conditions.length === 0) {
    return { ...physicalHealth, spared: [] };
  }
  // The snapshot's copy of a zone the athlete declared quiet (0/10, no impact, eased) is not
  // their word on it: it limits nothing (ADR-212), as the engine reads it.
  const quiet = quietDeclaredZones(declared, now);
  const limiting = physicalHealth.conditions.filter(
    (condition) =>
      condition.status !== 'RESOLVED' &&
      canLimitTraining(condition.type) &&
      !quiet.some((zone) => sameZone(zone, condition)),
  );
  const zones = new Map(
    limiting.map((condition) => [condition, sparedZone(condition, declared, now)] as const),
  );
  const capacities = limiting.map((condition) =>
    // Sparing the zone leaves an easy week, never an empty one.
    zones.get(condition) && condition.functionalCapacity === 'UNABLE'
      ? 'LIMITED'
      : (condition.functionalCapacity ?? 'FULL'),
  );
  return {
    aggregateTrainingCapacity: capacities.reduce<Capacity>(
      (worst, capacity) =>
        CAPACITY_ORDER.indexOf(capacity) > CAPACITY_ORDER.indexOf(worst) ? capacity : worst,
      'FULL',
    ),
    trainingBlockedByCondition: limiting.some(
      (condition) =>
        !zones.get(condition) &&
        condition.affectsTraining &&
        condition.severity >= BLOCKING_SEVERITY &&
        condition.functionalCapacity !== 'FULL',
    ),
    spared: [...zones.values()].filter((zone) => zone !== null),
  };
}

function blockedTrainingFinding(): RuleFinding {
  return {
    ruleCode: 'PHYSICAL_HEALTH_BLOCKED',
    severity: 'REJECTED',
    rationale:
      "Une condition physique active bloque actuellement l'entraînement — cette séance ne peut pas être confirmée telle quelle.",
    evidenceRefs: [
      'physicalHealth.trainingBlockedByCondition',
      'physicalHealth.primaryLimitingConditionId',
    ],
  };
}

function sparedZoneFinding(): RuleFinding {
  return {
    ruleCode: 'PHYSICAL_HEALTH_ZONE_SPARED',
    severity: 'REJECTED',
    rationale:
      'Ce sport charge une zone qui te fait trop mal en ce moment. Un sport qui l’épargne reste possible, en douceur.',
    evidenceRefs: ['physicalHealth.conditions'],
  };
}

function capacityFindings(
  proposal: GateProposal,
  capacity: NonNullable<GateContext['physicalHealth']>['aggregateTrainingCapacity'],
  isHighIntensity: boolean,
): RuleFinding[] {
  if (capacity === 'UNABLE') {
    return [
      {
        ruleCode: 'PHYSICAL_HEALTH_UNABLE',
        severity: 'REJECTED',
        rationale:
          "La capacité d'entraînement inférée est actuellement à zéro (condition physique active) — repos recommandé.",
        evidenceRefs: ['physicalHealth.aggregateTrainingCapacity'],
        saferAlternative: {
          ...proposal,
          type: 'STRENGTH',
          intensity: 'RECOVERY',
          durationMin: null,
          load: null,
          title: 'Mobilité / repos actif',
        },
      },
    ];
  }

  if (capacity === 'LIMITED' && isHighIntensity) {
    return [
      {
        ruleCode: 'PHYSICAL_HEALTH_LIMITED',
        severity: 'REJECTED',
        rationale:
          'Capacité limitée par une condition physique active — une séance haute intensité présente un risque disproportionné.',
        evidenceRefs: [
          'physicalHealth.aggregateTrainingCapacity',
          'physicalHealth.primaryLimitingConditionId',
        ],
        saferAlternative: {
          ...proposal,
          intensity: 'ENDURANCE',
          load: isSet(proposal.load) ? Math.round(proposal.load * 0.6) : null,
        },
      },
    ];
  }

  if (capacity === 'REDUCED' && isHighIntensity) {
    return [
      {
        ruleCode: 'PHYSICAL_HEALTH_REDUCED',
        severity: 'REQUIRES_CONFIRMATION',
        rationale:
          "Capacité réduite par une condition physique active — confirme que cette séance haute intensité reste raisonnable aujourd'hui.",
        evidenceRefs: ['physicalHealth.aggregateTrainingCapacity'],
      },
    ];
  }

  return [];
}

export const physicalHealthRule: PlanGateRule = (
  context: GateContext,
  proposal: GateProposal,
): RuleFinding[] => {
  const { physicalHealth } = context;
  if (!physicalHealth) {
    return [];
  }

  const signals = limitingSignals(physicalHealth, context.trainingZones, context.now);
  if (signals.trainingBlockedByCondition) {
    return [blockedTrainingFinding()];
  }

  // A hike loads what a run loads.
  const sport = proposal.type === 'HIKE' ? 'RUN' : proposal.type;
  if (sportZoneConflicts(sport, signals.spared).length > 0) {
    return [sparedZoneFinding()];
  }

  const isHighIntensity = isSet(proposal.intensity) && HIGH_INTENSITY.has(proposal.intensity);
  return capacityFindings(proposal, signals.aggregateTrainingCapacity, isHighIntensity);
};
