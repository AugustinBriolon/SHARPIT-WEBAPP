/**
 * How a question becomes numbers for the card classifier (ADR-220): its words, pairs of words and
 * pieces of words, each hashed to one of `COACH_WIDGET_DIMENSIONS` slots. Pieces of words are what
 * read a typo, a dictation slip or a missing accent as the word it was.
 */
import { normalizeCoachText } from '@sharpit/server/lib/coach/chat/coach-request-scope';

export const COACH_WIDGET_DIMENSIONS = 1 << 15;

/** FNV-1a, 32 bits: stable across machines, so a model trained here reads the same in production. */
function slot(feature: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < feature.length; index += 1) {
    hash ^= feature.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) % COACH_WIDGET_DIMENSIONS;
}

function lengthBucket(words: number): string {
  if (words <= 1) {
    return '1';
  }
  if (words <= 3) {
    return '3';
  }
  if (words <= 7) {
    return '7';
  }
  return words <= 15 ? '15' : 'long';
}

function pieces(word: string): string[] {
  const padded = `_${word}_`;
  const grams: string[] = [];
  for (let size = 3; size <= 5; size += 1) {
    for (let start = 0; start + size <= padded.length; start += 1) {
      grams.push(`c:${padded.slice(start, start + size)}`);
    }
  }
  return grams;
}

/** The slots a question lights, each once. Every lit slot weighs `1 / √count`. */
export function coachWidgetFeatures(question: string): { slots: number[]; weight: number } {
  const text = normalizeCoachText(question);
  const words = text
    .replace(/[^a-z0-9']+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  const names = [
    `l:${lengthBucket(words.length)}`,
    `q:${text.includes('?') ? 1 : 0}`,
    ...(words[0] ? [`f:${words[0]}`] : []),
    ...words.map((word) => `w:${word}`),
    ...words.slice(1).map((word, index) => `b:${words[index]} ${word}`),
    ...words.flatMap(pieces),
  ];
  const slots = [...new Set(names.map(slot))];
  return { slots, weight: 1 / Math.sqrt(slots.length) };
}
