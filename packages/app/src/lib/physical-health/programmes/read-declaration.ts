/**
 * What a declared pain says, once read (ADR-231): where, which side, what kind, and whether it says
 * anything real. Nothing here names an injury for the athlete: it reads their own words.
 * Pure: no I/O, no React.
 */

import {
  BOTH_WORDS,
  CONDITION_WORDS,
  FEELING_WORDS,
  LEFT_WORDS,
  LINK_WORDS,
  PLACE_WORDS,
  RIGHT_WORDS,
} from './body-words';
import { matchProgrammes } from './match';
import { programmeById } from './catalog';
import { isGibberish, isSameWord, slipsBetween, wordKey, wordsOf, type Word } from './text-match';

export type DeclaredSide = 'LEFT' | 'RIGHT' | 'BILATERAL';

export type DeclarationReading = {
  /** `clear`: a place or a named injury; `vague`: something hurts, not where; `unknown`: neither. */
  status: 'clear' | 'vague' | 'unknown';
  /** One of the body parts the app offers. */
  bodyPart: string | null;
  side: DeclaredSide | null;
  category: 'PAIN' | 'INJURY' | 'MOBILITY' | 'POSTURE' | null;
  /** The same text with its misspelt words put right; null when nothing changed. */
  corrected: string | null;
  /** The programmes these words point at, closest first. */
  programmeIds: string[];
};

type Phrase = { words: string[]; keys: string[] };

function phrase(text: string): Phrase {
  const words = wordsOf(text).filter(({ key }) => !LINK_WORDS.has(key));
  return { words: words.map(({ raw }) => raw), keys: words.map(({ key }) => key) };
}

const PLACES = PLACE_WORDS.flatMap(([part, words]) =>
  words.map((word) => ({ part, ...phrase(word) })),
).sort((a, b) => b.keys.length - a.keys.length);
const FEELINGS = FEELING_WORDS.map(phrase);
const CONDITIONS = CONDITION_WORDS.map(phrase);
const SIDES = [...LEFT_WORDS, ...RIGHT_WORDS, ...BOTH_WORDS].map(phrase);
const KNOWN = [...PLACES, ...FEELINGS, ...CONDITIONS, ...SIDES];
const KNOWN_KEYS = new Set(KNOWN.flatMap(({ keys }) => keys));

const says = (words: readonly Word[], { keys }: Phrase) =>
  keys.every((known) => words.some(({ key }) => isSameWord(key, known)));

/** An exact word first: « cou » and « coup » are a letter apart and nothing alike. */
function firstSaid<T extends Phrase>(words: readonly Word[], phrases: readonly T[]): T | undefined {
  const isExact = ({ keys }: T) => keys.every((known) => words.some(({ key }) => key === known));
  return phrases.find(isExact) ?? phrases.find((known) => says(words, known));
}

function sideOf(words: readonly Word[]): DeclaredSide | null {
  const said = (known: readonly string[]) =>
    known.some((word) => words.some(({ key }) => isSameWord(key, wordKey(word))));
  if (said(BOTH_WORDS) || (said(LEFT_WORDS) && said(RIGHT_WORDS))) {
    return 'BILATERAL';
  }
  if (said(LEFT_WORDS)) {
    return 'LEFT';
  }
  return said(RIGHT_WORDS) ? 'RIGHT' : null;
}

/** The first letter's case is kept; a plural stays a plural. */
function inTheShapeOf(typed: string, known: string): string {
  const plural = /[sx]$/i.test(typed) && !/[sx]$/i.test(known);
  const word = plural ? `${known}${known.endsWith('ou') ? 'x' : 's'}` : known;
  return typed[0] === typed[0].toUpperCase() && typed[0] !== typed[0].toLowerCase()
    ? word[0].toUpperCase() + word.slice(1)
    : word;
}

/** Only a word nothing knows is corrected, and only when one known word is the closest. */
function correctedText(text: string): string | null {
  const fixed = text.replace(/[\p{L}\p{N}]+/gu, (raw) => {
    const key = wordKey(raw);
    // « engourdies » is « engourdi »: a feminine is not a slip.
    if (LINK_WORDS.has(key) || KNOWN_KEYS.has(key) || KNOWN_KEYS.has(key.replace(/e$/, ''))) {
      return raw;
    }
    const close = KNOWN.flatMap(({ keys, words }) =>
      keys.flatMap((known, index) =>
        isSameWord(key, known) ? [{ word: words[index], slips: slipsBetween(key, known) }] : [],
      ),
    );
    const least = Math.min(...close.map(({ slips }) => slips));
    const nearest = close.filter(({ slips }) => slips === least).map(({ word }) => word);
    return new Set(nearest.map(wordKey)).size === 1 ? inTheShapeOf(raw, nearest[0]) : raw;
  });
  return fixed === text ? null : fixed;
}

function categoryOf(
  words: readonly Word[],
  hasPlace: boolean,
  programmeId: string | undefined,
): DeclarationReading['category'] {
  const nature = programmeId ? programmeById(programmeId)?.nature : undefined;
  const hurts = ['mal', 'douleur', 'douloureux', 'douloureuse', 'pain', 'painful', 'hurt', 'sore'];
  if (hurts.some((word) => says(words, phrase(word)))) {
    return 'PAIN';
  }
  if (nature === 'trait') {
    return 'POSTURE';
  }
  if (nature === 'mobility') {
    return 'MOBILITY';
  }
  if (firstSaid(words, CONDITIONS)) {
    return 'INJURY';
  }
  return hasPlace || nature ? 'PAIN' : null;
}

export function readDeclaration(text: string): DeclarationReading {
  const corrected = correctedText(text);
  const words = wordsOf(corrected ?? text).filter(({ key }) => !LINK_WORDS.has(key));
  const place = firstSaid(words, PLACES);
  const programmeIds = isGibberish(text) ? [] : matchProgrammes(corrected ?? text);
  const [first] = programmeIds;
  const isClear = !!place || !!firstSaid(words, CONDITIONS) || !!first;
  return {
    status: isClear ? 'clear' : firstSaid(words, FEELINGS) ? 'vague' : 'unknown',
    bodyPart: (first && programmeById(first)?.bodyPart) || place?.part || null,
    side: sideOf(words),
    category: categoryOf(words, !!place, first),
    corrected,
    programmeIds,
  };
}

/** Whether a place written by hand is one of the body's. */
export function isBodyPlace(text: string): boolean {
  return !!firstSaid(wordsOf(text), PLACES);
}

export type DeclarationProblem = {
  field: 'title' | 'bodyPart' | 'description';
  message: string;
};

const NOT_UNDERSTOOD =
  'Je n’ai pas reconnu de douleur ni de partie du corps. Écris par exemple « genou droit douloureux ».';
const NO_SUCH_PLACE = 'Je ne connais pas cet endroit du corps. Choisis-le dans la liste.';
const NOT_READABLE = 'Je n’arrive pas à lire ta note. Écris-la avec des mots simples.';

/**
 * Why a declaration cannot be kept, or null (ADR-231). What the plan reads must be real: a title
 * names a place, a feeling or an injury, a place is one of the body's, a note is made of words.
 */
export function declarationProblem(note: {
  title?: string | null;
  bodyPart?: string | null;
  description?: string | null;
}): DeclarationProblem | null {
  if (note.title && readDeclaration(note.title).status === 'unknown') {
    return { field: 'title', message: NOT_UNDERSTOOD };
  }
  if (note.bodyPart && !isBodyPlace(note.bodyPart)) {
    return { field: 'bodyPart', message: NO_SUCH_PLACE };
  }
  if (note.description && isGibberish(note.description)) {
    return { field: 'description', message: NOT_READABLE };
  }
  return null;
}
