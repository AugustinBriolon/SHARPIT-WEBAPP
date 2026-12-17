import type { SessionIntensity } from '@prisma/client';
import { isSet } from '@sharpit/shared/value';
import type {
  EndurancePrescription,
  EnduranceSport,
  EnduranceStep,
} from '@sharpit/app/lib/planned-session/endurance/endurance-prescription';
import {
  defaultTargetForIntensity,
  type AthleteThresholds,
} from '@sharpit/app/lib/planned-session/endurance/endurance-targets';

/**
 * How much a structured endurance session asks, read step by step: its length, the time spent
 * working (tempo and above) and its training stress. Two versions of a session are compared on
 * it, so a load announced for a change is computed from the change (ADR-200) and not guessed.
 */
export type EnduranceDose = {
  totalSec: number;
  /** Time at tempo or above. */
  workSec: number;
  /** Hours × (share of threshold)ⁿ × 100: the TSS family, whose ratio between two versions holds. */
  stress: number;
};

type Thresholds = Pick<AthleteThresholds, 'runThresholdPaceSecPerKm' | 'swimCssSecPer100m'>;

/** Water resists with the cube of speed where a run or a ride is scored on its square. */
const STRESS_EXPONENT: Record<EnduranceSport, number> = { RUN: 2, BIKE: 2, SWIM: 3 };

/**
 * Threshold speed for a step given in metres. Without the athlete's own, an ordinary one: both
 * versions are timed on it, so the comparison holds.
 */
const NOMINAL_THRESHOLD_SPEED: Record<EnduranceSport, number> = { RUN: 3.5, BIKE: 9, SWIM: 1 };

const HARD = new Set<SessionIntensity>(['TEMPO', 'THRESHOLD', 'VO2MAX', 'RACE']);

export function isHardIntensity(intensity: SessionIntensity | null | undefined): boolean {
  return isSet(intensity) && HARD.has(intensity);
}

/** Middle of an intensity's band, as a share of threshold. */
function anchorShare(sport: EnduranceSport, intensity: SessionIntensity): number {
  const { pctMin, pctMax } = defaultTargetForIntensity(sport, intensity).target;
  return ((pctMin ?? 0) + (pctMax ?? 0)) / 200;
}

/** The share of threshold a step holds. An unguided easy step is ridden at recovery. */
function stepShare(
  step: EnduranceStep,
  sport: EnduranceSport,
  sessionIntensity: SessionIntensity | null,
): number {
  if (step.kind === 'rest') {
    return 0;
  }
  const { pctMin, pctMax } = step.target;
  if (isSet(pctMin) && isSet(pctMax)) {
    return (pctMin + pctMax) / 200;
  }
  return anchorShare(
    sport,
    step.kind === 'interval' ? (sessionIntensity ?? 'ENDURANCE') : 'RECOVERY',
  );
}

/** True for a step of work at tempo or above. */
export function isWorkStep(
  step: EnduranceStep,
  sport: EnduranceSport,
  sessionIntensity: SessionIntensity | null,
): boolean {
  const { pctMin: tempoFloor } = defaultTargetForIntensity(sport, 'TEMPO').target;
  return (
    step.kind === 'interval' &&
    stepShare(step, sport, sessionIntensity) >= (tempoFloor ?? 100) / 100 - 0.001
  );
}

function thresholdSpeed(sport: EnduranceSport, thresholds: Thresholds | null): number {
  if (sport === 'RUN' && thresholds?.runThresholdPaceSecPerKm) {
    return 1000 / thresholds.runThresholdPaceSecPerKm;
  }
  if (sport === 'SWIM' && thresholds?.swimCssSecPer100m) {
    return 100 / thresholds.swimCssSecPer100m;
  }
  return NOMINAL_THRESHOLD_SPEED[sport];
}

/** A step's length in seconds; a distance at the speed the step holds, an open step as nothing. */
export function stepSeconds(
  step: EnduranceStep,
  sport: EnduranceSport,
  sessionIntensity: SessionIntensity | null,
  thresholds: Thresholds | null,
): number {
  if (step.duration.type === 'time') {
    return step.duration.seconds;
  }
  if (step.duration.type === 'lap') {
    return 0;
  }
  const share = stepShare(step, sport, sessionIntensity) || 0.5;
  return step.duration.meters / (thresholdSpeed(sport, thresholds) * share);
}

export function enduranceDose(input: {
  prescription: EndurancePrescription;
  intensity: SessionIntensity | null;
  thresholds?: Thresholds | null;
}): EnduranceDose {
  const { prescription, intensity, thresholds = null } = input;
  const { sport } = prescription;
  const dose: EnduranceDose = { totalSec: 0, workSec: 0, stress: 0 };
  for (const block of prescription.blocks) {
    const times = block.kind === 'repeat' ? block.iterations : 1;
    for (const step of block.kind === 'repeat' ? block.steps : [block.step]) {
      const seconds = times * stepSeconds(step, sport, intensity, thresholds);
      dose.totalSec += seconds;
      dose.workSec += isWorkStep(step, sport, intensity) ? seconds : 0;
      dose.stress +=
        (seconds / 3600) * stepShare(step, sport, intensity) ** STRESS_EXPONENT[sport] * 100;
    }
  }
  return dose;
}
