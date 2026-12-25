import type { SessionIntensity } from '@prisma/client';
import {
  NO_TARGET,
  singleStepPrescription,
  type EnduranceBlock,
  type EndurancePrescription,
  type EnduranceSport,
  type EnduranceStep,
} from '@sharpit/app/lib/planned-session/endurance/endurance-prescription';
import { rescaleEndurancePrescription } from '@sharpit/app/lib/planned-session/endurance/endurance-rescale';
import {
  defaultTargetForIntensity,
  type AthleteThresholds,
} from '@sharpit/app/lib/planned-session/endurance/endurance-targets';
import { contradictsIntensity } from '@sharpit/app/lib/planned-session/endurance/session-coherence';
import {
  enduranceDose,
  isHardIntensity,
  isWorkStep,
  stepSeconds,
} from '@sharpit/app/lib/planned-session/endurance/session-dose';

/**
 * A session rewritten for another intensity (ADR-200). Moving up puts timed blocks inside the
 * easy outing, it does not turn the whole outing into tempo: fifty minutes of continuous tempo
 * announced as « +10 % » were ridden at +55 %, or not run at all.
 */

type Thresholds = Pick<AthleteThresholds, 'runThresholdPaceSecPerKm' | 'swimCssSecPer100m'>;

/** The blocks a session can hold: minutes per block and between, and their share of its main part. */
type BlockShape = {
  share: number;
  minRep: number;
  maxRep: number;
  recovery: number;
  maxReps: number;
};

type HardIntensity = 'TEMPO' | 'THRESHOLD' | 'VO2MAX';

const BLOCK_SHAPES: Record<HardIntensity, Record<EnduranceSport, BlockShape>> = {
  TEMPO: {
    RUN: { share: 0.6, minRep: 6, maxRep: 10, recovery: 2, maxReps: 3 },
    BIKE: { share: 0.7, minRep: 8, maxRep: 12, recovery: 3, maxReps: 3 },
    SWIM: { share: 0.6, minRep: 3, maxRep: 6, recovery: 1, maxReps: 4 },
  },
  THRESHOLD: {
    RUN: { share: 0.55, minRep: 4, maxRep: 8, recovery: 2, maxReps: 4 },
    BIKE: { share: 0.6, minRep: 6, maxRep: 10, recovery: 4, maxReps: 3 },
    SWIM: { share: 0.55, minRep: 2, maxRep: 4, recovery: 1, maxReps: 5 },
  },
  VO2MAX: {
    RUN: { share: 0.5, minRep: 2, maxRep: 3, recovery: 2, maxReps: 6 },
    BIKE: { share: 0.5, minRep: 2, maxRep: 4, recovery: 3, maxReps: 6 },
    SWIM: { share: 0.5, minRep: 1, maxRep: 2, recovery: 1, maxReps: 8 },
  },
};

const timed = (
  kind: EnduranceStep['kind'],
  minutes: number,
  target: EnduranceStep['target'] = NO_TARGET,
): EnduranceStep => ({ kind, duration: { type: 'time', seconds: minutes * 60 }, target });

const plain = (step: EnduranceStep): EnduranceBlock => ({ kind: 'step', step });

/** Length under which an unstructured session is left as one piece. */
const STRUCTURED_FROM_MIN = 35;

/** The steps a session without any stands for: an easy start, its main part, an easy end. */
export function impliedPrescription(
  sport: EnduranceSport,
  durationMin: number,
  intensity: SessionIntensity | null,
): EndurancePrescription {
  const { target } = defaultTargetForIntensity(sport, intensity);
  if (durationMin < STRUCTURED_FROM_MIN) {
    return singleStepPrescription({ sport, durationMin, target });
  }
  const warmup = durationMin >= 75 ? 15 : 10;
  const cooldown = durationMin >= 60 ? 10 : 5;
  return {
    version: 1,
    sport,
    blocks: [
      plain(timed('warmup', warmup)),
      plain(timed('interval', durationMin - warmup - cooldown, target)),
      plain(timed('cooldown', cooldown)),
    ],
  };
}

function withoutContradiction(step: EnduranceStep, intensity: SessionIntensity): EnduranceStep {
  return step.notes && contradictsIntensity(step.notes, intensity)
    ? { ...step, notes: null }
    : step;
}

/** The most blocks, of the longest length, that fit in the main part. Null when none does. */
function fitBlocks(mainMin: number, shape: BlockShape): { reps: number; minutes: number } | null {
  for (let reps = shape.maxReps; reps >= 2; reps -= 1) {
    const minutes = Math.min(
      shape.maxRep,
      Math.floor((mainMin * shape.share) / reps - shape.recovery),
    );
    if (minutes >= shape.minRep) {
      return { reps, minutes };
    }
  }
  return null;
}

/** Pool sets already made of repeats are swum faster, as they are; drills stay drills. */
function raiseRepeats(
  prescription: EndurancePrescription,
  intensity: SessionIntensity,
): EndurancePrescription | null {
  const { target } = defaultTargetForIntensity(prescription.sport, intensity);
  let raised = false;
  const blocks = prescription.blocks.map((block): EnduranceBlock => {
    if (block.kind !== 'repeat') {
      return block;
    }
    const steps = block.steps.map((step) => {
      if (step.kind !== 'interval' || step.stroke === 'drill') {
        return step;
      }
      raised = true;
      return withoutContradiction({ ...step, target }, intensity);
    });
    return { ...block, steps };
  });
  return raised ? { ...prescription, blocks } : null;
}

/**
 * The easy session with blocks of work inside, at the same length. Null when its main part is
 * too short to hold two: the session is then better left as planned.
 */
export function addWorkBlocks(
  prescription: EndurancePrescription,
  intensity: SessionIntensity,
): EndurancePrescription | null {
  const raised = raiseRepeats(prescription, intensity);
  if (raised) {
    return raised;
  }
  const { sport, blocks } = prescription;
  const mainSeconds = (block: EnduranceBlock): number =>
    block.kind === 'step' &&
    (block.step.kind === 'interval' || block.step.kind === 'recovery') &&
    block.step.duration.type === 'time'
      ? block.step.duration.seconds
      : 0;
  const index = blocks.reduce(
    (best, block, i) => (mainSeconds(block) > mainSeconds(blocks[best]!) ? i : best),
    0,
  );
  const main = blocks[index]!;
  const mainMin = Math.floor(mainSeconds(main) / 60);
  const shape = BLOCK_SHAPES[intensity === 'RACE' ? 'THRESHOLD' : (intensity as HardIntensity)];
  const fit = shape && main.kind === 'step' ? fitBlocks(mainMin, shape[sport]) : null;
  if (!fit || main.kind !== 'step') {
    return null;
  }
  const { recovery } = shape[sport];
  const easySeconds = mainSeconds(main) - fit.reps * (fit.minutes + recovery) * 60;
  const work = timed('interval', fit.minutes, defaultTargetForIntensity(sport, intensity).target);
  const stroke = main.step.stroke ? { stroke: main.step.stroke } : {};
  return {
    ...prescription,
    blocks: [
      ...blocks.slice(0, index),
      plain({ ...main.step, duration: { type: 'time', seconds: easySeconds } }),
      {
        kind: 'repeat',
        iterations: fit.reps,
        steps: [
          { ...work, ...stroke },
          { ...timed('recovery', recovery), ...stroke },
        ],
      },
      ...blocks.slice(index + 1),
    ],
  };
}

/**
 * The same session with part of its work taken out and its intensity kept. Null when it holds
 * no work to take out.
 */
export function trimWork(
  prescription: EndurancePrescription,
  intensity: SessionIntensity | null,
  keep: number,
): EndurancePrescription | null {
  // Fewer sprints is not a lighter morning: the legs still go all the way (ADR-234).
  if (prescription.focus === 'SPRINT') {
    return null;
  }
  const { sport } = prescription;
  let trimmed = false;
  const shorten = (step: EnduranceStep): EnduranceStep => {
    trimmed = true;
    if (step.duration.type === 'time') {
      const minutes = Math.max(1, Math.round((step.duration.seconds * keep) / 60));
      return { ...step, duration: { type: 'time', seconds: minutes * 60 } };
    }
    if (step.duration.type === 'distance') {
      const meters = Math.max(50, Math.round((step.duration.meters * keep) / 50) * 50);
      return { ...step, duration: { type: 'distance', meters } };
    }
    return step;
  };
  const blocks = prescription.blocks.map((block): EnduranceBlock => {
    if (block.kind === 'step') {
      return isWorkStep(block.step, sport, intensity) ? plain(shorten(block.step)) : block;
    }
    if (!block.steps.some((step) => isWorkStep(step, sport, intensity))) {
      return block;
    }
    if (block.iterations >= 3) {
      trimmed = true;
      return { ...block, iterations: Math.max(1, Math.round(block.iterations * keep)) };
    }
    return {
      ...block,
      steps: block.steps.map((step) => (isWorkStep(step, sport, intensity) ? shorten(step) : step)),
    };
  });
  return trimmed ? { ...prescription, blocks } : null;
}

/** The outing without its work: easy start, one steady easy part, easy end, at a given length. */
export function flattenToEasy(input: {
  prescription: EndurancePrescription;
  durationMin: number;
  from: SessionIntensity | null;
  to: SessionIntensity;
  thresholds?: Thresholds | null;
}): EndurancePrescription {
  const { prescription, durationMin, from, to, thresholds = null } = input;
  const { sport } = prescription;
  const steps = prescription.blocks.flatMap((block) => (block.kind === 'step' ? [block.step] : []));
  const edge = (kind: 'warmup' | 'cooldown'): EnduranceStep[] => {
    const found = steps.find((step) => step.kind === kind);
    const minutes = found ? Math.round(stepSeconds(found, sport, from, thresholds) / 60) : 0;
    return found && minutes > 0
      ? [{ ...found, duration: { type: 'time', seconds: minutes * 60 } }]
      : [];
  };
  const { target } = defaultTargetForIntensity(sport, to);
  const steady: EndurancePrescription = {
    ...prescription,
    focus: undefined,
    blocks: [
      ...edge('warmup').map(plain),
      plain(timed('interval', durationMin, target)),
      ...edge('cooldown').map(plain),
    ],
  };
  return (
    rescaleEndurancePrescription({ prescription: steady, durationMin, intensity: to }) ??
    singleStepPrescription({ sport, durationMin, target })
  );
}

/** Work steps moved to another hard intensity, their lengths untouched. */
function retargetWork(
  prescription: EndurancePrescription,
  to: SessionIntensity,
): EndurancePrescription {
  const { target } = defaultTargetForIntensity(prescription.sport, to);
  const move = (step: EnduranceStep): EnduranceStep =>
    isWorkStep(step, prescription.sport, to) ? withoutContradiction({ ...step, target }, to) : step;
  return {
    ...prescription,
    blocks: prescription.blocks.map((block): EnduranceBlock =>
      block.kind === 'step' ? plain(move(block.step)) : { ...block, steps: block.steps.map(move) },
    ),
  };
}

/**
 * The steps of a session moved to another intensity and length. Easy to hard adds blocks, hard
 * to easy removes them, and a move on one side of the line keeps the shape. Null when the steps
 * cannot follow: the session is then derived from its length and intensity.
 */
export function rewriteEndurance(input: {
  prescription: EndurancePrescription;
  durationMin: number;
  from: SessionIntensity | null;
  to: SessionIntensity | null;
  thresholds?: Thresholds | null;
}): EndurancePrescription | null {
  const { prescription, durationMin, from, to, thresholds } = input;
  const before = enduranceDose({ prescription, intensity: from, thresholds });
  const wasHard = before.workSec > 0;
  if (to && isHardIntensity(to) && !wasHard) {
    const resized =
      rescaleEndurancePrescription({ prescription, durationMin, intensity: from }) ?? prescription;
    const raised = addWorkBlocks(resized, to);
    if (raised) {
      return raised;
    }
  }
  if (to && !isHardIntensity(to) && wasHard) {
    return flattenToEasy({ prescription, durationMin, from, to, thresholds });
  }
  const rescaled = rescaleEndurancePrescription({ prescription, durationMin, intensity: to });
  if (rescaled) {
    return to
      ? {
          ...rescaled,
          blocks: rescaled.blocks.map((block) =>
            block.kind === 'step' ? plain(withoutContradiction(block.step, to)) : block,
          ),
        }
      : rescaled;
  }
  const sameLength = Math.abs(before.totalSec / 60 - durationMin) <= durationMin * 0.15;
  return to && wasHard && sameLength ? retargetWork(prescription, to) : null;
}
