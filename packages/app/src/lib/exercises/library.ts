import libraryJson from '@sharpit/app/data/exercise-library.json';
import { z } from 'zod';
import {
  EQUIPMENT_CATALOG,
  EQUIPMENT_ITEM_IDS,
  type EquipmentItemId,
  type StrengthVenue,
} from '@sharpit/app/lib/equipment/catalog';
import { exerciseTokens, normalizeExerciseKey } from '@sharpit/app/lib/exercises/normalize';

/**
 * The exercises SharpIt prescribes (ADR-252): one name each, the gear it takes, the movement it is
 * and the catalog entry that shows it. The week engine writes from it, the coach chooses in it, and
 * a session naming anything else is refused. The app draws each of these names with the same gear
 * (`scripts/exercise-motions.py`, LIBRARY).
 */
const exerciseSchema = z.object({
  name: z.string().min(1),
  /** Null when the catalog holds no picture done with this gear. */
  catalogId: z.string().nullable(),
  /** Id in `movement-taxonomy.json`. */
  movement: z.string().min(1),
  /** Every group is needed, any one item of a group is enough. None: nothing to own. */
  needs: z.array(z.array(z.enum(EQUIPMENT_ITEM_IDS)).min(1)).default([]),
  /** Done on a machine or a cable, which only a gym has. */
  gymOnly: z.boolean().default(false),
  aliases: z.array(z.string().min(1)).default([]),
});

export type LibraryExercise = z.infer<typeof exerciseSchema>;

export const EXERCISE_LIBRARY: readonly LibraryExercise[] = z
  .array(exerciseSchema)
  .parse(libraryJson);

function indexed(): ReadonlyMap<string, LibraryExercise> {
  const index = new Map<string, LibraryExercise>();
  for (const exercise of EXERCISE_LIBRARY) {
    for (const label of [exercise.name, ...exercise.aliases]) {
      const key = normalizeExerciseKey(label);
      if (index.has(key)) {
        throw new Error(`exercise-library: « ${label} » names two exercises`);
      }
      index.set(key, exercise);
    }
  }
  return index;
}

const BY_LABEL = indexed();

/** The exercise a label names, its brackets left aside: « Oiseau avec élastique (Band Pull-Apart) ». */
export function libraryExercise(label: string): LibraryExercise | null {
  return (
    BY_LABEL.get(normalizeExerciseKey(label)) ??
    BY_LABEL.get(normalizeExerciseKey(label.replace(/\([^)]*\)/g, ' '))) ??
    null
  );
}

/** What the athlete can train with. `gym` opens everything. */
export type StrengthGear = {
  gym: boolean;
  owned: readonly EquipmentItemId[];
  /** The heaviest dumbbell at home, when said. */
  maxDumbbellKg?: number;
};

/** Null when the athlete never said where they train nor with what: nothing can be refused them. */
export function strengthGearOf(equipment: {
  strengthVenue: StrengthVenue | null;
  owned: readonly EquipmentItemId[];
  maxDumbbellKg?: number;
}): StrengthGear | null {
  const { strengthVenue, owned, maxDumbbellKg } = equipment;
  if (strengthVenue === null) {
    return null;
  }
  return {
    gym: strengthVenue === 'gym' || strengthVenue === 'both',
    owned: strengthVenue === 'bodyweight' ? [] : owned,
    maxDumbbellKg,
  };
}

/** The most this exercise can be loaded at home, or null when nothing limits it. */
export function maxLoadKg(
  { needs }: Pick<LibraryExercise, 'needs'>,
  { gym, maxDumbbellKg }: StrengthGear,
): number | null {
  const isDumbbell = needs.flat().includes('strength_dumbbells');
  return !gym && isDumbbell ? (maxDumbbellKg ?? null) : null;
}

/** A band is a band, listed under strength or under mobility. */
const SAME_GEAR: Partial<Record<EquipmentItemId, EquipmentItemId>> = {
  strength_bands: 'mobility_bands',
};

export function canDoWith(
  { needs, gymOnly }: Pick<LibraryExercise, 'needs' | 'gymOnly'>,
  { gym, owned }: StrengthGear,
): boolean {
  if (gym) {
    return true;
  }
  const has = (item: EquipmentItemId) =>
    owned.includes(item) || owned.includes(SAME_GEAR[item] ?? item);
  return !gymOnly && needs.every((anyOf) => anyOf.some(has));
}

const GEAR_LABEL = new Map(EQUIPMENT_CATALOG.map(({ id, label }) => [id, label.toLowerCase()]));

/** « haltères + banc », « machine de salle ». */
export function gearLabel({ needs, gymOnly }: LibraryExercise): string {
  if (gymOnly) {
    return 'machine de salle';
  }
  return needs.map((anyOf) => anyOf.map((item) => GEAR_LABEL.get(item)).join(' ou ')).join(' + ');
}

/** The exercises nearest to a label, by shared words, the athlete's own gear only. */
export function nearestExercises(label: string, gear: StrengthGear | null, limit = 3): string[] {
  const words = new Set(exerciseTokens(label));
  return EXERCISE_LIBRARY.filter((exercise) => !gear || canDoWith(exercise, gear))
    .map(({ name, aliases }) => ({
      name,
      score: Math.max(
        ...[name, ...aliases].map((spelling) => {
          const tokens = exerciseTokens(spelling);
          const shared = tokens.filter((token) => words.has(token) && !WEAK_WORDS.has(token));
          return shared.length / Math.max(tokens.length, words.size, 1);
        }),
      ),
    }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ name }) => name);
}

/** Words that say how an exercise is done, not which it is. */
const WEAK_WORDS = new Set([
  'avec',
  'sur',
  'une',
  'un',
  'de',
  'des',
  'du',
  'la',
  'le',
  'au',
  'aux',
]);
