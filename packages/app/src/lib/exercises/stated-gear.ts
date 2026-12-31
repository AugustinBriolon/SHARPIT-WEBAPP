import { canonicalConcept } from '@sharpit/app/lib/exercises/lexicon';
import { exerciseTokens, normalizeExerciseKey } from '@sharpit/app/lib/exercises/normalize';
import type { ExerciseCatalogEntry } from '@sharpit/app/lib/exercises/types';

type Pictured = Pick<ExerciseCatalogEntry, 'name' | 'equipment'>;

const usesOneOf =
  (...words: string[]) =>
  ({ equipment }: Pictured) =>
    words.some((word) => equipment.includes(word));

/** Rings and straps are filed under body weight: their name says them. */
const isSuspended = ({ name }: Pictured) => /\bring|suspen/.test(name);

/** Gear a label can say, by the lexicon's concept, the most telling first. */
const GEAR: ReadonlyArray<readonly [string, (media: Pictured) => boolean]> = [
  ['ring', isSuspended],
  ['suspension', isSuspended],
  ['machine', usesOneOf('cable', 'machine')],
  ['kettlebell', usesOneOf('kettlebell')],
  ['dumbbell', usesOneOf('dumbbell')],
  ['barbell', usesOneOf('barbell', 'smith', 'trap bar')],
  ['band', usesOneOf('band')],
];

/** Bars that are held or hung from, not loaded. */
const NOT_A_BARBELL = /\bbarres? (de traction|fixe|basse|de dips)\b/;

/**
 * The gear a label says an exercise is done with (« aux anneaux », « avec élastique »), or null when
 * it says none or offers a choice (« Dips lestés ou poids du corps »). The app reads names the same
 * way (`ExerciseGear.swift`).
 */
export function statedGear(label: string): { fits: (media: Pictured) => boolean } | null {
  const key = normalizeExerciseKey(label);
  if (/\bou\b/.test(key)) {
    return null;
  }
  const concepts = new Set(exerciseTokens(key.replace(NOT_A_BARBELL, ' ')).map(canonicalConcept));
  const stated = GEAR.find(([concept]) => concepts.has(concept));
  return stated ? { fits: stated[1] } : null;
}
