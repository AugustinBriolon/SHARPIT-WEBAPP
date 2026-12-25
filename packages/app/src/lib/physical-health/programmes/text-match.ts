/** Reading words despite accents, plurals and a slip of the finger (ADR-231). Pure. */

export type Word = {
  /** As typed, its accents and case kept. */
  raw: string;
  /** Lower case, no accent, singular: what is compared. */
  key: string;
};

/** One word as it is compared. Short words keep their last letter: « dos », « os », « bras ». */
export function wordKey(raw: string): string {
  const plain = raw
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[^\p{L}\p{N}]/gu, '');
  return plain.length > 4 ? plain.replace(/s$|(?<=ou)x$/, '') : plain;
}

export function wordsOf(text: string): Word[] {
  return (text.match(/[\p{L}\p{N}]+/gu) ?? [])
    .map((raw) => ({ raw, key: wordKey(raw) }))
    .filter(({ key }) => key !== '');
}

/** The slips between two words: a letter added, missed, changed or swapped with the next. */
export function slipsBetween(a: string, b: string): number {
  let [before, last] = [[] as number[], Array.from({ length: b.length + 1 }, (_, i) => i)];
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const swap = i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1];
      row[j] = Math.min(
        last[j] + 1,
        row[j - 1] + 1,
        last[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
        swap ? before[j - 2] + 1 : Infinity,
      );
    }
    [before, last] = [last, row];
  }
  return last[b.length];
}

/** How many slips a word of this length forgives: none on a short one, where every word is close. */
export function slipsAllowed(key: string): number {
  if (key.length < 5) {
    return 0;
  }
  return key.length < 9 ? 1 : 2;
}

export function isSameWord(typed: string, known: string): boolean {
  const limit = Math.min(slipsAllowed(typed), slipsAllowed(known));
  return (
    typed === known ||
    (Math.abs(typed.length - known.length) <= limit && slipsBetween(typed, known) <= limit)
  );
}

const VOWEL = /[aeiouyæœ]/;

/** Keys hit at random, not a word: no vowel, a wall of consonants, the same letter over and over. */
function isNoise(key: string): boolean {
  return (
    key.length > 3 &&
    /^\p{L}+$/u.test(key) &&
    (!VOWEL.test(key) ||
      /[bcdfghjklmnpqrstvwxz]{6,}/.test(key) ||
      /(.)\1{2,}/.test(key) ||
      /^(.{1,3})\1{2,}/.test(key) ||
      key.length > 25)
  );
}

/** A text where half the words or more are keys hit at random. */
export function isGibberish(text: string): boolean {
  const words = wordsOf(text).filter(({ key }) => key.length > 3);
  return words.length > 0 && words.filter(({ key }) => isNoise(key)).length * 2 >= words.length;
}
