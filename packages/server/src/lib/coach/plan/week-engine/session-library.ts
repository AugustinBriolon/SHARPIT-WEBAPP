import type { SessionIntensity } from '@prisma/client';
import type { MovementPattern } from '@sharpit/app/lib/exercises/movement-taxonomy';
import { estimateStrengthPrescriptionMinutes } from '@sharpit/server/lib/planned-session/strength/strength-session-template';

/**
 * The sessions the week engine writes (ADR-201), in the generation shape the model used to
 * fill: an endurance session is its steps, a strength session its exercises. Parameterised by
 * sport, intensity and length; the load is read from the steps, never guessed.
 */

export type EnduranceType = 'RUN' | 'BIKE' | 'SWIM';
export type Effort = Exclude<SessionIntensity, 'RACE'>;

export type EngineStep = {
  kind: 'warmup' | 'interval' | 'recovery' | 'rest' | 'cooldown';
  minutes: number;
  effort?: Effort;
  stroke?: 'free' | 'mixed' | 'drill';
};
export type EngineBlock = { times?: number; steps: EngineStep[] };
export type EnginePrescription = { blocks: EngineBlock[]; poolLengthM?: number };

export type EngineStrengthSet = {
  exercise: string;
  intent: 'STRENGTH' | 'CORE' | 'MOBILITY';
  pattern: MovementPattern | null;
  sets: number;
  reps: number;
  durationSec: number | null;
  weightKg: null;
  restMode: 'lap';
  restSec: null;
  notes: null;
};

/** Intensity factor of an effort: load = hours × IF² × 100, the TSS convention. */
const INTENSITY_FACTOR: Record<Effort, number> = {
  RECOVERY: 0.55,
  ENDURANCE: 0.68,
  TEMPO: 0.82,
  THRESHOLD: 0.95,
  VO2MAX: 1.05,
};
/** Warm-ups, recoveries and cool-downs are easy by definition. */
const EASY_STEP_FACTOR = 0.6;
/** Strength costs the legs less than its minutes of running would. */
const STRENGTH_LOAD_PER_MIN = 0.5;

type RepShape = { rep: number; recovery: number; maxReps: number; restKind: 'recovery' | 'rest' };

const REP_SHAPES: Record<EnduranceType, Partial<Record<Effort, RepShape>>> = {
  RUN: {
    TEMPO: { rep: 10, recovery: 3, maxReps: 4, restKind: 'recovery' },
    THRESHOLD: { rep: 8, recovery: 2, maxReps: 6, restKind: 'recovery' },
    VO2MAX: { rep: 3, recovery: 3, maxReps: 8, restKind: 'recovery' },
  },
  BIKE: {
    TEMPO: { rep: 15, recovery: 5, maxReps: 4, restKind: 'recovery' },
    THRESHOLD: { rep: 12, recovery: 4, maxReps: 5, restKind: 'recovery' },
    VO2MAX: { rep: 4, recovery: 4, maxReps: 8, restKind: 'recovery' },
  },
  SWIM: {
    TEMPO: { rep: 5, recovery: 1, maxReps: 6, restKind: 'rest' },
    THRESHOLD: { rep: 4, recovery: 1, maxReps: 8, restKind: 'rest' },
    VO2MAX: { rep: 2, recovery: 1, maxReps: 10, restKind: 'rest' },
  },
};

const isSwim = (type: EnduranceType) => type === 'SWIM';

function step(
  type: EnduranceType,
  kind: EngineStep['kind'],
  minutes: number,
  effort?: Effort,
): EngineStep {
  const swimStroke = kind === 'warmup' || kind === 'cooldown' ? 'mixed' : 'free';
  const stroke = isSwim(type) ? swimStroke : undefined;
  return {
    kind,
    minutes,
    ...(effort && kind !== 'rest' ? { effort } : {}),
    ...(stroke && kind !== 'rest' ? { stroke } : {}),
  };
}

/** A continuous outing: warm-up, the work at one effort, cool-down. */
function steadySession(type: EnduranceType, minutes: number, effort: Effort): EnginePrescription {
  if (minutes < 30) {
    return { blocks: [{ steps: [step(type, 'interval', minutes, effort)] }] };
  }
  const warmup = minutes >= 75 ? 15 : 10;
  const cooldown = 5;
  return {
    blocks: [
      { steps: [step(type, 'warmup', warmup, 'RECOVERY')] },
      { steps: [step(type, 'interval', minutes - warmup - cooldown, effort)] },
      { steps: [step(type, 'cooldown', cooldown, 'RECOVERY')] },
    ],
  };
}

/** Repeats at the effort, as many as the main part holds; the rest of it is easy. */
function repeatSession(
  type: EnduranceType,
  minutes: number,
  effort: Effort,
  shape: RepShape,
): EnginePrescription {
  const warmup = minutes >= 50 ? 15 : 10;
  const cooldown = 10;
  const main = Math.max(0, minutes - warmup - cooldown);
  const reps = Math.min(shape.maxReps, Math.floor(main / (shape.rep + shape.recovery)));
  if (reps < 2) {
    // Too short for two repeats: one continuous block at the effort, never an easy outing
    // carrying a hard title (ADR-205).
    return {
      blocks: [
        { steps: [step(type, 'warmup', warmup, 'RECOVERY')] },
        { steps: [step(type, 'interval', main, effort)] },
        { steps: [step(type, 'cooldown', cooldown, 'RECOVERY')] },
      ],
    };
  }
  const easy = main - reps * (shape.rep + shape.recovery);
  return {
    blocks: [
      { steps: [step(type, 'warmup', warmup, 'RECOVERY')] },
      ...(easy >= 5 ? [{ steps: [step(type, 'interval', easy, 'ENDURANCE')] }] : []),
      {
        times: reps,
        steps: [
          step(type, 'interval', shape.rep, effort),
          step(type, shape.restKind, shape.recovery, 'RECOVERY'),
        ],
      },
      { steps: [step(type, 'cooldown', cooldown + (easy < 5 ? easy : 0), 'RECOVERY')] },
    ],
  };
}

export function enduranceSession(
  type: EnduranceType,
  minutes: number,
  intensity: Effort,
): EnginePrescription {
  const shape = REP_SHAPES[type][intensity];
  return shape
    ? repeatSession(type, minutes, intensity, shape)
    : steadySession(type, minutes, intensity);
}

/**
 * Minutes of work a hard session should hold, floor and ceiling, for a trained athlete (four weeks
 * at 150 load a week or more) and a lighter one (ADR-205). Below the floor the session does not
 * train what it names; above the ceiling it costs more than a week can absorb.
 */
export const QUALITY_DOSE: Record<
  'TEMPO' | 'THRESHOLD' | 'VO2MAX',
  { trained: [number, number]; light: [number, number] }
> = {
  TEMPO: { trained: [30, 60], light: [20, 45] },
  THRESHOLD: { trained: [24, 50], light: [16, 40] },
  VO2MAX: { trained: [15, 30], light: [10, 24] },
};
export const TRAINED_WEEKLY_LOAD = 150;

/** The most of a week's endurance time the long session takes: less as the week holds more. */
export function longShareCap(enduranceSessions: number): number {
  return enduranceSessions >= 5 ? 0.4 : 0.5;
}

/** Minutes a hard session needs to hold `work` minutes of its effort: warm-up, repeats, cool-down. */
export function minutesForWork(
  type: EnduranceType,
  intensity: Effort,
  work: number,
  round: 'ceil' | 'floor' = 'ceil',
): number | null {
  const shape = REP_SHAPES[type][intensity];
  if (!shape) {
    return null;
  }
  const count = round === 'ceil' ? Math.ceil(work / shape.rep) : Math.floor(work / shape.rep);
  const reps = Math.min(shape.maxReps, Math.max(2, count));
  return 15 + reps * (shape.rep + shape.recovery) + 10;
}

/** Load of the steps: each minute counts at its effort's intensity factor. */
export function prescriptionLoad(prescription: EnginePrescription): number {
  let points = 0;
  for (const block of prescription.blocks) {
    for (const entry of block.steps) {
      const factor =
        entry.kind === 'interval' && entry.effort
          ? INTENSITY_FACTOR[entry.effort]
          : EASY_STEP_FACTOR;
      points += (block.times ?? 1) * (entry.minutes / 60) * factor ** 2 * 100;
    }
  }
  return Math.round(points);
}

export function prescriptionMinutes(prescription: EnginePrescription): number {
  return prescription.blocks.reduce(
    (sum, block) =>
      sum + (block.times ?? 1) * block.steps.reduce((inner, entry) => inner + entry.minutes, 0),
    0,
  );
}

/** Repeats split by hard steps, read back for a title: « 4 × 8 min ». Null for a steady one. */
export function repeatLabel(prescription: EnginePrescription): string | null {
  const repeat = prescription.blocks.find((block) => (block.times ?? 1) > 1);
  const work = repeat?.steps.find((entry) => entry.kind === 'interval');
  return repeat && work ? `${repeat.times} × ${work.minutes} min` : null;
}

const set = (
  exercise: string,
  intent: EngineStrengthSet['intent'],
  pattern: MovementPattern | null,
  /** Sets, reps, and the seconds a held set lasts. */
  [sets, reps, durationSec = null]: [number, number, (number | null)?],
): EngineStrengthSet => ({
  exercise,
  intent,
  pattern,
  sets,
  reps,
  durationSec,
  weightKg: null,
  restMode: 'lap',
  restSec: null,
  notes: null,
});

/**
 * The blocks of `strength-session-template` in order — activation, targeted work, loaded
 * strength, core, stretching — with exercises from the movement taxonomy. At the gym for an
 * athlete who has lifted loads before, at home otherwise.
 */
export function strengthSession(atGym: boolean): EngineStrengthSet[] {
  return [
    set('Cercles de hanche', 'MOBILITY', null, [1, 10]),
    set('Balancement des jambes avant et arrière', 'MOBILITY', null, [1, 10]),
    set('Clamshell avec élastique', 'STRENGTH', 'HIP_ABDUCTION', [3, 15]),
    set('Exercice de mollet debout', 'STRENGTH', 'CALF_RAISE', [3, 15]),
    atGym
      ? set('Soulevé de terre une jambe', 'STRENGTH', 'HINGE_UNILATERAL', [3, 8])
      : set('Extension de hanche sur une jambe', 'STRENGTH', 'HIP_EXTENSION', [3, 12]),
    set('Fente bulgare', 'STRENGTH', 'SQUAT_UNILATERAL', [3, 8]),
    atGym
      ? set('Squat gobelet', 'STRENGTH', 'SQUAT', [4, 6])
      : set('Squat', 'STRENGTH', 'SQUAT', [4, 15]),
    atGym
      ? set('Rowing haltère', 'STRENGTH', 'HORIZONTAL_PULL', [3, 10])
      : set('Pompe', 'STRENGTH', 'HORIZONTAL_PUSH', [3, 12]),
    set('Planche latérale', 'CORE', 'CORE_ANTI_LATERAL', [3, 0, 40]),
    set('Étirement du mollet', 'MOBILITY', null, [1, 0, 60]),
    set('Étirement fléchisseur de la hanche en fente', 'MOBILITY', null, [1, 0, 60]),
  ];
}

/** Work that leaves a sore limb out: what replaces an exercise loading a protected zone. */
export function zoneSafeSets(): EngineStrengthSet[] {
  return [
    set('Dead Bug', 'CORE', 'CORE_ANTI_EXTENSION', [3, 10]),
    set('Pallof press', 'CORE', 'CORE_ANTI_ROTATION', [3, 10]),
    set('Bras et jambe opposés en équilibre', 'CORE', 'CORE_ANTI_ROTATION', [3, 10]),
    set('Tirage face', 'STRENGTH', 'HORIZONTAL_PULL', [3, 12]),
    set('Planche', 'CORE', 'CORE_ANTI_EXTENSION', [3, 0, 45]),
  ];
}

/** Range work held long enough to count as mobility, not as a warm-up. */
export function mobilitySession(): EngineStrengthSet[] {
  return [
    set('Étirement chat et vache', 'MOBILITY', null, [1, 10]),
    set('Étirement 90/90', 'MOBILITY', null, [2, 0, 60]),
    set('Étirement fléchisseur de la hanche en fente', 'MOBILITY', null, [2, 0, 60]),
    set('Étirement des ischio-jambiers', 'MOBILITY', null, [2, 0, 60]),
    set('Étirement du muscle piriforme', 'MOBILITY', null, [2, 0, 60]),
    set('Étirement du mollet', 'MOBILITY', null, [2, 0, 60]),
    set("Étirement posture de l'enfant", 'MOBILITY', null, [2, 0, 60]),
    set('Rotation thoracique', 'MOBILITY', null, [1, 10]),
  ];
}

/** The minutes a list of exercises takes, rounded up to five, as the Gate's audit reads it. */
export function strengthMinutes(sets: readonly EngineStrengthSet[]): number {
  return Math.ceil(estimateStrengthPrescriptionMinutes(sets) / 5) * 5;
}

export function strengthLoad(minutes: number): number {
  return Math.round(minutes * STRENGTH_LOAD_PER_MIN);
}
