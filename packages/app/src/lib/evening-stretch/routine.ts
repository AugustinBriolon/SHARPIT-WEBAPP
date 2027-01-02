/**
 * The stretches of an evening (ADR-268): chosen by what the day loaded, long enough to fill the
 * minutes asked, never on a place to spare. Pure.
 */
import type { CatalogBodyPart } from '@sharpit/app/lib/physical-health/sensitive-zones';
import type { AthleteLocale } from '@sharpit/shared/locale';

export const EVENING_FOCUSES = ['legs', 'hips', 'back', 'shoulders', 'whole'] as const;
export type EveningFocus = (typeof EVENING_FOCUSES)[number];

/** Keys of the app's own figures: it draws the movement from them. */
type MoveKey =
  | 'hip-flexor-stretch'
  | 'seated-hamstring-stretch'
  | 'calf-stretch'
  | 'ninety-ninety'
  | 'child-pose'
  | 'quad-stretch'
  | 'butterfly-stretch'
  | 'cat-cow'
  | 'chest-stretch-wall'
  | 'cross-body-stretch'
  | 'standing-side-stretch'
  | 'thoracic-rotation';

export type EveningMove = {
  key: MoveKey;
  name: string;
  /** How many times it is held, and how long each. */
  holds: number;
  seconds: number;
  /** One hold a side. */
  isSided: boolean;
};

type Move = Omit<EveningMove, 'key' | 'name'> & {
  names: Record<AthleteLocale, string>;
  groups: readonly CatalogBodyPart[];
};

const sided = { holds: 2, seconds: 60, isSided: true } as const;

const MOVES: Record<MoveKey, Move> = {
  'hip-flexor-stretch': {
    ...sided,
    names: { fr: 'Fléchisseur de hanche', en: 'Hip flexor' },
    groups: ['upper legs'],
  },
  'seated-hamstring-stretch': {
    ...sided,
    isSided: false,
    names: { fr: 'Ischios', en: 'Hamstrings' },
    groups: ['upper legs'],
  },
  'calf-stretch': {
    ...sided,
    names: { fr: 'Mollets', en: 'Calves' },
    groups: ['lower legs'],
  },
  'ninety-ninety': {
    ...sided,
    names: { fr: 'Hanches', en: 'Hips' },
    groups: ['upper legs'],
  },
  'child-pose': {
    holds: 1,
    seconds: 120,
    isSided: false,
    names: { fr: 'Dos', en: 'Back' },
    groups: ['back'],
  },
  'quad-stretch': {
    ...sided,
    names: { fr: 'Quadriceps', en: 'Quads' },
    groups: ['upper legs'],
  },
  'butterfly-stretch': {
    holds: 1,
    seconds: 90,
    isSided: false,
    names: { fr: 'Adducteurs', en: 'Adductors' },
    groups: ['upper legs'],
  },
  'cat-cow': {
    holds: 1,
    seconds: 60,
    isSided: false,
    names: { fr: 'Dos en mouvement', en: 'Moving back' },
    groups: ['back'],
  },
  'chest-stretch-wall': {
    ...sided,
    names: { fr: 'Pectoraux', en: 'Chest' },
    groups: ['chest', 'shoulders'],
  },
  'cross-body-stretch': {
    ...sided,
    names: { fr: 'Épaules', en: 'Shoulders' },
    groups: ['shoulders'],
  },
  'standing-side-stretch': {
    ...sided,
    names: { fr: 'Flancs', en: 'Sides' },
    groups: ['waist'],
  },
  'thoracic-rotation': {
    ...sided,
    names: { fr: 'Haut du dos', en: 'Upper back' },
    groups: ['back'],
  },
};

/** What each evening takes, the most useful first. The child's pose ends them all. */
const ORDER: Record<EveningFocus, readonly MoveKey[]> = {
  legs: [
    'hip-flexor-stretch',
    'seated-hamstring-stretch',
    'calf-stretch',
    'ninety-ninety',
    'quad-stretch',
    'butterfly-stretch',
    'standing-side-stretch',
    'cat-cow',
  ],
  hips: [
    'hip-flexor-stretch',
    'ninety-ninety',
    'quad-stretch',
    'cat-cow',
    'butterfly-stretch',
    'thoracic-rotation',
    'seated-hamstring-stretch',
    'chest-stretch-wall',
  ],
  back: [
    'cat-cow',
    'ninety-ninety',
    'hip-flexor-stretch',
    'thoracic-rotation',
    'standing-side-stretch',
    'chest-stretch-wall',
    'butterfly-stretch',
  ],
  shoulders: [
    'chest-stretch-wall',
    'cross-body-stretch',
    'thoracic-rotation',
    'standing-side-stretch',
    'cat-cow',
    'hip-flexor-stretch',
    'ninety-ninety',
  ],
  whole: [
    'cat-cow',
    'hip-flexor-stretch',
    'seated-hamstring-stretch',
    'chest-stretch-wall',
    'ninety-ninety',
    'calf-stretch',
    'standing-side-stretch',
  ],
};
const LAST: MoveKey = 'child-pose';

/** Getting into place, before each hold. */
export const SETTLE_SECONDS = 10;
/** An evening may run this much over what was asked: never a minute. */
const OVER_SECONDS = 30;

const lengthOf = ({ holds, seconds }: Pick<Move, 'holds' | 'seconds'>) =>
  holds * (seconds + SETTLE_SECONDS);

export function eveningRoutine(
  focus: EveningFocus,
  minutes: number,
  spared: ReadonlySet<CatalogBodyPart>,
  locale: AthleteLocale,
): EveningMove[] {
  const isFree = (key: MoveKey) => MOVES[key].groups.every((group) => !spared.has(group));
  const end = isFree(LAST) ? [LAST] : [];
  const room =
    minutes * 60 + OVER_SECONDS - end.reduce((sum, key) => sum + lengthOf(MOVES[key]), 0);
  const kept: MoveKey[] = [];
  let length = 0;
  // A place to spare leaves room: the rest of the body takes it.
  for (const key of new Set([...ORDER[focus], ...ORDER.whole, ...ORDER.shoulders])) {
    if (isFree(key) && length + lengthOf(MOVES[key]) <= room) {
      kept.push(key);
      length += lengthOf(MOVES[key]);
    }
  }
  return [...kept, ...end].map((key) => {
    const { names, holds, seconds, isSided } = MOVES[key];
    return { key, name: names[locale], holds, seconds, isSided };
  });
}

/** How long it really takes, settling in included. */
export function routineSeconds(moves: readonly EveningMove[]): number {
  return moves.reduce((sum, move) => sum + lengthOf(move), 0);
}
