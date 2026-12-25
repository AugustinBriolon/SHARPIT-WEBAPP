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
  notes: string | null;
  /** Set for a programme's exercise, known by its id (ADR-232). */
  exerciseCatalogId?: string;
  perSide?: boolean;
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

/** How a level bends the reference repeats: shorter ones for a novice, more of them for an elite. */
export type RepTuning = {
  repScale: number;
  extraReps: number;
  /** VO2max in repeats of about a minute rather than three or four (ADR-228). */
  shortRepeats?: boolean;
};
const REFERENCE: RepTuning = { repScale: 1, extraReps: 0 };

/** The same work cut three times shorter: one minute hard, one easy, as many as hold in it. */
function shortened(shape: RepShape): RepShape {
  return { ...shape, rep: 1, recovery: 1, maxReps: shape.maxReps * Math.min(3, shape.rep) };
}

function shapeFor(type: EnduranceType, effort: Effort, tune: RepTuning): RepShape | undefined {
  const reference = REP_SHAPES[type][effort];
  const shape =
    reference && tune.shortRepeats && effort === 'VO2MAX' ? shortened(reference) : reference;
  return (
    shape && {
      ...shape,
      rep: Math.max(1, Math.round(shape.rep * tune.repScale)),
      recovery: Math.max(1, Math.round(shape.recovery * tune.repScale)),
      maxReps: shape.maxReps + tune.extraReps,
    }
  );
}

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

const SWIM_DRILLS: EngineBlock = {
  times: 4,
  steps: [
    { kind: 'interval', minutes: 1, effort: 'ENDURANCE', stroke: 'drill' },
    { kind: 'rest', minutes: 0.5 },
  ],
};
const drillMinutes = (block: EngineBlock) =>
  (block.times ?? 1) * block.steps.reduce((sum, entry) => sum + entry.minutes, 0);

/** A continuous outing: warm-up, the work at one effort, cool-down. */
function steadySession(type: EnduranceType, minutes: number, effort: Effort): EnginePrescription {
  if (minutes < 30) {
    return { blocks: [{ steps: [step(type, 'interval', minutes, effort)] }] };
  }
  const warmup = minutes >= 75 ? 15 : 10;
  const cooldown = 5;
  // A swim opens on technique: four drills of a minute before the main set (ADR-207).
  const drills = isSwim(type) && minutes >= 40 ? SWIM_DRILLS : null;
  const main = minutes - warmup - cooldown - (drills ? drillMinutes(drills) : 0);
  return {
    blocks: [
      { steps: [step(type, 'warmup', warmup, 'RECOVERY')] },
      ...(drills ? [drills] : []),
      { steps: [step(type, 'interval', main, effort)] },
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
  // Under half an hour the warm-up and cool-down shrink with the session, never to nothing.
  const warmup = minutes >= 50 ? 15 : Math.min(10, Math.round(minutes * 0.4));
  const cooldown = Math.min(10, Math.round(minutes * 0.2));
  const main = Math.max(1, minutes - warmup - cooldown);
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

/**
 * A run-walk (ADR-218), for a runner who cannot yet hold twenty minutes: five minutes of brisk
 * walking, then bouts of running each followed by a walk, then a walk to cool down. Couch-to-5K
 * opens on sixty seconds of running and ninety of walking; longer bouts take a longer walk.
 */
export function runWalkSession(minutes: number, bout: number): EnginePrescription {
  const walk = bout <= 2 ? 1.5 : 2;
  const reps = Math.max(1, Math.floor((minutes - 10) / (bout + walk)));
  const cooldown = minutes - 5 - reps * (bout + walk);
  return {
    blocks: [
      { steps: [step('RUN', 'warmup', 5, 'RECOVERY')] },
      {
        times: reps,
        steps: [
          step('RUN', 'interval', bout, 'ENDURANCE'),
          step('RUN', 'recovery', walk, 'RECOVERY'),
        ],
      },
      { steps: [step('RUN', 'cooldown', cooldown, 'RECOVERY')] },
    ],
  };
}

export function enduranceSession(
  type: EnduranceType,
  minutes: number,
  intensity: Effort,
  tune: RepTuning = REFERENCE,
): EnginePrescription {
  const shape = shapeFor(type, intensity, tune);
  return shape
    ? repeatSession(type, minutes, intensity, shape)
    : steadySession(type, minutes, intensity);
}

/** Race-effort blocks inside a long outing: ten minutes running, fifteen riding, easy in between. */
const LONG_BLOCK: Partial<Record<EnduranceType, { rep: number; recovery: number }>> = {
  RUN: { rep: 10, recovery: 5 },
  BIKE: { rep: 15, recovery: 5 },
};

/** Shorter than this, blocks would make a hard session of it. */
const LONG_HOLDS_FROM = 75;

/**
 * A long outing that holds the race's effort (ADR-229): easy first, then blocks at tempo when the
 * legs are already tired, as the race asks. Null when `work` minutes do not make two blocks.
 */
export function longWithRaceEffort(
  type: EnduranceType,
  minutes: number,
  work: number,
): EnginePrescription | null {
  const shape = LONG_BLOCK[type];
  const reps = shape ? Math.floor(work / shape.rep) : 0;
  if (!shape || reps < 2 || minutes < LONG_HOLDS_FROM) {
    return null;
  }
  const lead = minutes - 15 - 10 - reps * (shape.rep + shape.recovery);
  if (lead < 15) {
    return null;
  }
  return {
    blocks: [
      { steps: [step(type, 'warmup', 15, 'RECOVERY')] },
      { steps: [step(type, 'interval', lead, 'ENDURANCE')] },
      {
        times: reps,
        steps: [
          step(type, 'interval', shape.rep, 'TEMPO'),
          step(type, 'recovery', shape.recovery, 'RECOVERY'),
        ],
      },
      { steps: [step(type, 'cooldown', 10, 'RECOVERY')] },
    ],
  };
}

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
  tune: RepTuning = REFERENCE,
): number | null {
  const shape = shapeFor(type, intensity, tune);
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
  // The repeats of the work, not a swim's technique drills.
  const isWork = (entry: EngineStep) =>
    entry.kind === 'interval' && entry.effort !== 'ENDURANCE' && entry.effort !== 'RECOVERY';
  const repeat = prescription.blocks.find(
    (block) => (block.times ?? 1) > 1 && block.steps.some(isWork),
  );
  const work = repeat?.steps.find(isWork);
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

export type StrengthFocus = 'full' | 'lower' | 'upper';
export type MobilityFocus = 'hips' | 'spine';

/**
 * The blocks of `strength-session-template` in order — activation, targeted work, loaded
 * strength, core, stretching — with exercises from the movement taxonomy, at the gym or at home.
 * Three sessions a coach rotates (ADR-207): the whole body for an endurance athlete, then the legs
 * and the upper body apart, so two sessions of a week are never the same one.
 */
export function strengthSession(
  atGym: boolean,
  focus: StrengthFocus = 'full',
): EngineStrengthSet[] {
  if (focus === 'upper') {
    return [
      set('Rotation thoracique', 'MOBILITY', null, [1, 10]),
      set('Étirement chat et vache', 'MOBILITY', null, [1, 10]),
      set('Tirage face', 'STRENGTH', 'HORIZONTAL_PULL', [3, 15]),
      atGym
        ? set('Développé militaire', 'STRENGTH', 'VERTICAL_PUSH', [3, 8])
        : set('Pompe piquée', 'STRENGTH', 'VERTICAL_PUSH', [3, 8]),
      atGym
        ? set('Rowing haltère', 'STRENGTH', 'HORIZONTAL_PULL', [4, 8])
        : set('Tirage australien', 'STRENGTH', 'HORIZONTAL_PULL', [4, 8]),
      set('Pompe', 'STRENGTH', 'HORIZONTAL_PUSH', [3, 12]),
      set('Dead Bug', 'CORE', 'CORE_ANTI_EXTENSION', [3, 10]),
      set('Pallof press', 'CORE', 'CORE_ANTI_ROTATION', [3, 10]),
      set('Planche', 'CORE', 'CORE_ANTI_EXTENSION', [3, 0, 45]),
      set("Étirement posture de l'enfant", 'MOBILITY', null, [1, 0, 60]),
      set('Étirement des obliques', 'MOBILITY', null, [1, 0, 60]),
    ];
  }
  if (focus === 'lower') {
    return [
      set('Cercles de hanche', 'MOBILITY', null, [1, 10]),
      set('Balancement des jambes avant et arrière', 'MOBILITY', null, [1, 10]),
      set('Monster walk', 'STRENGTH', 'HIP_ABDUCTION', [3, 15]),
      set('Exercice de mollet debout', 'STRENGTH', 'CALF_RAISE', [3, 15]),
      atGym
        ? set('Soulevé de terre roumain', 'STRENGTH', 'HINGE', [4, 8])
        : set('Glute Bridge', 'STRENGTH', 'HIP_EXTENSION', [4, 15]),
      set('Montée sur banc', 'STRENGTH', 'SQUAT_UNILATERAL', [3, 10]),
      atGym
        ? set('Squat gobelet', 'STRENGTH', 'SQUAT', [4, 8])
        : set('Squat', 'STRENGTH', 'SQUAT', [4, 15]),
      set('Fente', 'STRENGTH', 'SQUAT_UNILATERAL', [3, 10]),
      set('Planche latérale', 'CORE', 'CORE_ANTI_LATERAL', [3, 0, 40]),
      set('Étirement des ischio-jambiers', 'MOBILITY', null, [1, 0, 60]),
      set('Étirement fessier', 'MOBILITY', null, [1, 0, 60]),
    ];
  }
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

/** The movements a longer session adds, by focus, placed before the stretches. */
export function withExtraExercises(
  sets: EngineStrengthSet[],
  focus: StrengthFocus,
  atGym: boolean,
  count: number,
): EngineStrengthSet[] {
  if (count <= 0) {
    return sets;
  }
  const extras: Record<StrengthFocus, EngineStrengthSet[]> = {
    full: [
      set('Dead Bug', 'CORE', 'CORE_ANTI_EXTENSION', [3, 10]),
      atGym
        ? set('Hip thrust', 'STRENGTH', 'HIP_EXTENSION', [3, 10])
        : set('Glute Bridge', 'STRENGTH', 'HIP_EXTENSION', [3, 15]),
    ],
    lower: [
      set('Chaise', 'STRENGTH', 'SQUAT', [3, 0, 45]),
      set('Dead Bug', 'CORE', 'CORE_ANTI_EXTENSION', [3, 10]),
    ],
    upper: [
      atGym
        ? set('Traction assistée', 'STRENGTH', 'VERTICAL_PULL', [3, 6])
        : set('Planche avec élévation de bras', 'CORE', 'CORE_ANTI_EXTENSION', [3, 10]),
      set('Crunch bicyclette', 'CORE', 'CORE_ROTATION', [3, 15]),
    ],
  };
  const stretches = sets.slice(-2);
  return [...sets.slice(0, -2), ...extras[focus].slice(0, count), ...stretches];
}

/** A level's sets on the loaded exercises: one fewer for a novice. */
export function withLevelSets(sets: EngineStrengthSet[], delta: number): EngineStrengthSet[] {
  return delta === 0
    ? sets
    : sets.map((entry) =>
        entry.intent === 'STRENGTH' ? { ...entry, sets: Math.max(2, entry.sets + delta) } : entry,
      );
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

/** Range work held long enough to count as mobility, not as a warm-up: hips and legs, or the spine. */
export function mobilitySession(focus: MobilityFocus = 'hips'): EngineStrengthSet[] {
  if (focus === 'spine') {
    return [
      set('Étirement chat et vache', 'MOBILITY', null, [1, 10]),
      set('Rotation thoracique', 'MOBILITY', null, [2, 10]),
      set("Étirement posture de l'enfant", 'MOBILITY', null, [2, 0, 60]),
      set('Étirement des obliques', 'MOBILITY', null, [2, 0, 60]),
      set('Flexion Buste Avant', 'MOBILITY', null, [2, 0, 60]),
      set('Étirement fessier', 'MOBILITY', null, [2, 0, 60]),
      set('Étirement 90/90', 'MOBILITY', null, [2, 0, 60]),
      set('Étirement ischio debout', 'MOBILITY', null, [2, 0, 60]),
    ];
  }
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
