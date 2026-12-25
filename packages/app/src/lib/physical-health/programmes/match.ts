/** The programmes an athlete's words point at (ADR-232). Proposed, never decided. Pure. */

import { REHAB_PROGRAMMES, type RehabProgramme } from './catalog';
import { LINK_WORDS } from './body-words';
import { isSameWord, wordsOf } from './text-match';

/** More than this is a list to read, not a question to answer. */
const MAX_PROPOSED = 3;

const keysOf = (text: string) =>
  wordsOf(text)
    .map(({ key }) => key)
    .filter((key) => !LINK_WORDS.has(key));

const ALIASES = REHAB_PROGRAMMES.map((programme) => ({
  id: programme.id,
  aliases: programme.aliases.map(keysOf).filter((keys) => keys.length > 0),
}));

/** The programmes named in the text, the one whose name takes the most words first. */
export function matchProgrammes(text: string): string[] {
  const typed = keysOf(text);
  const scored = ALIASES.map(({ id, aliases }) => ({
    id,
    score: Math.max(
      0,
      ...aliases
        .filter((keys) => keys.every((known) => typed.some((key) => isSameWord(key, known))))
        // More words named, then more letters: « talon d'achille » over « talon ».
        .map((keys) => keys.length * 100 + keys.join('').length),
    ),
  })).filter(({ score }) => score > 0);
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_PROPOSED)
    .map(({ id }) => id);
}

const NATURES: Record<string, RehabProgramme['nature'][]> = {
  PAIN: ['pain'],
  INJURY: ['pain'],
  POSTURE: ['trait'],
  MOBILITY: ['mobility', 'trait'],
};

/**
 * What to propose for a zone: what its words name, then what its place and kind may be. A kneecap
 * and the band beside it are two programmes; only the athlete knows which one it is.
 */
export function proposedProgrammes(zone: {
  title: string;
  bodyPart: string | null;
  category: string;
  description?: string | null;
}): RehabProgramme[] {
  const natures = NATURES[zone.category] ?? [];
  const named = matchProgrammes([zone.title, zone.description ?? ''].join(' '));
  const byId = new Map(REHAB_PROGRAMMES.map((programme) => [programme.id, programme]));
  const nearby = REHAB_PROGRAMMES.filter(
    ({ bodyPart, nature }) => bodyPart === zone.bodyPart && natures.includes(nature),
  );
  const all = [...named.flatMap((id) => byId.get(id) ?? []), ...nearby];
  return [...new Set(all)].slice(0, MAX_PROPOSED);
}
