import programmesJson from '@sharpit/app/data/rehab-programmes.json';
import { normalizeExerciseKey } from '@sharpit/app/lib/exercises/normalize';

/** The exercise programmes behind a pain, a stiffness or a posture (ADR-232). Pure data. */

export type Localised<T = string> = { fr: T; en: T };
export type PhaseKey = 'calm' | 'rebuild' | 'return';

export type ProgrammeExercise = {
  name: Localised;
  cue: Localised;
  /** The illustrated exercise it is, by id: never looked for by name, a near name is another move. */
  catalogId: string | null;
  sets: number;
  reps: number | null;
  seconds: number | null;
  perSide: boolean;
};

export type ProgrammePhase = {
  key: PhaseKey;
  title: Localised;
  goal: Localised;
  nextWhen: Localised;
  perWeek: number;
  exercises: ProgrammeExercise[];
};

export type RehabProgramme = {
  id: string;
  name: Localised;
  aliases: string[];
  bodyPart: string;
  /** `pain` settles, `mobility` loosens, `trait` is a build: strengthened, not straightened. */
  nature: 'pain' | 'mobility' | 'trait';
  /** Sent to a doctor, never exercised from the app. */
  referral: boolean;
  verdict: Localised;
  selfCheck: Localised | null;
  urgent: Localised<string[]>;
  consult: Localised<string[]>;
  phases: ProgrammePhase[];
  weeks: number[];
  giveUpWeeks: number;
  training: Record<'run' | 'bike' | 'swim' | 'strength', Localised>;
  sources: { title: string; url: string; strength: string }[];
};

export const REHAB_PROGRAMMES = programmesJson as RehabProgramme[];

const BY_EXERCISE_NAME = new Map(
  REHAB_PROGRAMMES.flatMap(({ phases }) => phases)
    .flatMap(({ exercises }) => exercises)
    .flatMap((exercise) =>
      Object.values(exercise.name).map((name) => [normalizeExerciseKey(name), exercise] as const),
    ),
);

/** The programmes' exercise of this name, in either language. */
export function programmeExerciseNamed(name: string): ProgrammeExercise | undefined {
  return BY_EXERCISE_NAME.get(normalizeExerciseKey(name));
}

const BY_ID = new Map(REHAB_PROGRAMMES.map((programme) => [programme.id, programme]));

export function programmeById(id: string | null | undefined): RehabProgramme | undefined {
  return id ? BY_ID.get(id) : undefined;
}
