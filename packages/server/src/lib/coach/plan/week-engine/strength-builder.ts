import type { AthleteLocale } from '@sharpit/shared/locale';
import type { EquipmentItemId, StrengthVenue } from '@sharpit/app/lib/equipment/catalog';
import {
  canDoWith,
  libraryExercise,
  maxLoadKg,
  type StrengthGear,
} from '@sharpit/app/lib/exercises/library';
import {
  resolveMovement,
  type MovementPattern,
} from '@sharpit/app/lib/exercises/movement-taxonomy';
import { exerciseLoadProfile } from '@sharpit/app/lib/physical-health/exercise-load-profile';
import {
  exerciseZoneConflict,
  type SensitiveZone,
} from '@sharpit/app/lib/physical-health/sensitive-zones';
import type { EngineStrengthSet, StrengthFocus } from './session-library';
import type { StrengthDose } from './strength-dose';
import {
  nextHoldSec,
  nextLoadedSet,
  nextReps,
  recentDays,
  takesLoad,
  type StrengthLog,
} from './strength-progression';

/**
 * A strength session built for one athlete and one week (ADR-233): each place in the session is a
 * movement family, filled with the hardest exercise the athlete has the gear and the practice for,
 * dosed by the season, loaded from what they last lifted, and paired with one that rests it.
 */

export type StrengthAthlete = {
  venue: StrengthVenue | null;
  owned: readonly EquipmentItemId[];
  /** The heaviest dumbbell at home, when said. */
  maxDumbbellKg?: number;
  log: StrengthLog;
  /** Zones no exercise may load. */
  zones: readonly SensitiveZone[];
  /** Zones coming back: exercises load them, jumps do not. */
  easing: readonly SensitiveZone[];
  isNovice: boolean;
  /** Sets the level takes from each accessory: the main lifts keep the week's. */
  setsDelta: number;
  /** Exercises a high-level athlete adds. */
  extras: number;
  /** Runs: the jumps serve running economy. */
  runs: boolean;
  /** The health declared rules them out (ADR-241). */
  noJumps?: boolean;
  noLoadedHinge?: boolean;
  /** Stretching has its own evenings (ADR-268): the session ends with its last lift. */
  stretchesApart?: boolean;
};

export type StrengthRequest = {
  focus: StrengthFocus;
  dose: StrengthDose;
  /** The day after is hard or long: nothing for the legs. */
  sparesLegs: boolean;
  /** The upper-body day of an endurance athlete also loads the hamstrings and the calves. */
  addsLegs: boolean;
  start: Date;
  maxMinutes: number | null;
  locale: AthleteLocale;
};

// ── Exercises ─────────────────────────────────────────────────────────────────

type Range = readonly [number, number];

type Option = {
  /** A name of the exercise library, which says the gear it takes (ADR-252). */
  name: string;
  /** Repetitions when no load makes it harder; a loaded one takes the week's dose. */
  reps?: Range;
  hold?: Range;
  /** Not for a novice, or only once the exercise before it in the list is mastered. */
  novice?: false;
  after?: { exercise: string; reps?: number; kg?: number };
  /** Bends forward under a load: some declared conditions rule it out (ADR-241). */
  loadedHinge?: true;
};

type Place =
  | 'squat'
  | 'hinge'
  | 'lunge'
  | 'row'
  | 'pull'
  | 'press'
  | 'push'
  | 'hamstrings'
  | 'calves'
  | 'soleus'
  | 'adductors'
  | 'cuff'
  | 'side'
  | 'front'
  | 'twist';

/** Easiest first. The last one the athlete can do is the one written. */
const OPTIONS: Record<Place, readonly Option[]> = {
  squat: [
    { name: 'Squat', reps: [12, 20] },
    { name: 'Fente bulgare', reps: [8, 12], novice: false },
    { name: 'Pistol squat', reps: [4, 8], after: { exercise: 'Fente bulgare', reps: 12 } },
    { name: 'Squat gobelet' },
    // Past thirty kilos the arms give out before the legs do.
    { name: 'Squat avec barre', after: { exercise: 'Squat gobelet', kg: 30 } },
  ],
  hinge: [
    { name: 'Pont fessier', reps: [12, 20] },
    { name: 'Pont fessier sur une jambe', reps: [8, 15], novice: false },
    { name: 'Soulevé de terre roumain avec haltères', loadedHinge: true },
    { name: 'Soulevé de terre roumain avec barre', loadedHinge: true },
  ],
  lunge: [{ name: 'Montée sur une marche', reps: [8, 15] }, { name: 'Fente avec haltères' }],
  row: [
    { name: 'Tirage face avec élastique', reps: [12, 15] },
    { name: 'Tirage australien', reps: [6, 12] },
    { name: 'Tirage horizontal au TRX', reps: [6, 12] },
    { name: 'Tirage horizontal aux anneaux', reps: [6, 12] },
    { name: 'Rowing haltère' },
  ],
  pull: [
    { name: 'Tirage australien', reps: [6, 12] },
    { name: 'Tirage horizontal au TRX', reps: [6, 12] },
    { name: 'Tirage horizontal aux anneaux', reps: [6, 12] },
    { name: 'Tirage vertical à la poulie' },
    { name: 'Traction', reps: [3, 10], after: { exercise: 'Tirage australien', reps: 12 } },
  ],
  press: [
    { name: 'Pompe piquée', reps: [6, 12], novice: false },
    { name: 'Développé militaire avec haltères' },
    { name: 'Développé militaire avec barre' },
  ],
  push: [
    { name: 'Pompe sur les genoux', reps: [8, 15] },
    { name: 'Pompe', reps: [8, 15], novice: false },
    { name: 'Développé couché avec haltères', after: { exercise: 'Pompe', reps: 15 } },
  ],
  hamstrings: [
    { name: 'Leg curl glissé', reps: [6, 12] },
    { name: 'Leg curl allongé à la machine' },
    { name: 'Nordic hamstring', reps: [3, 6], after: { exercise: 'Leg curl glissé', reps: 12 } },
  ],
  calves: [
    { name: 'Montée sur pointes', reps: [12, 20] },
    { name: 'Mollet debout sur une jambe', reps: [8, 15], novice: false },
  ],
  soleus: [{ name: 'Montée sur pointes', reps: [12, 20] }, { name: 'Mollet assis avec haltères' }],
  adductors: [{ name: 'Planche de Copenhague', hold: [15, 30], novice: false }],
  cuff: [{ name: "Rotation externe d'épaule avec élastique", reps: [12, 15] }],
  side: [{ name: 'Planche latérale', hold: [30, 60] }],
  front: [{ name: 'Dead bug', reps: [8, 12] }],
  twist: [
    { name: 'Bird dog', reps: [8, 12] },
    { name: 'Pallof press avec élastique', reps: [10, 12] },
  ],
};

/** The lifts that carry the week's sets and repetitions; the rest is accessory work. */
const MAIN: ReadonlySet<Place> = new Set([
  'squat',
  'hinge',
  'row',
  'pull',
  'press',
  'push',
  'lunge',
]);
/** Loaded, an accessory stays at moderate repetitions: slow and controlled, not a main lift. */
const ACCESSORY_REPS = 8;

/** In the order they are done, partners side by side. */
const SESSIONS: Record<StrengthFocus, readonly Place[]> = {
  full: ['squat', 'row', 'hinge', 'push', 'calves', 'side'],
  lower: ['squat', 'hinge', 'lunge', 'side', 'calves', 'front'],
  upper: ['press', 'row', 'push', 'pull', 'cuff', 'twist'],
};
const EXTRAS: Record<StrengthFocus, readonly Place[]> = {
  full: ['hamstrings', 'cuff'],
  lower: ['hamstrings', 'twist'],
  upper: ['front', 'side'],
};
/** What the upper-body day adds so the tendons are loaded twice a week. */
const LEG_ACCESSORIES: readonly Place[] = ['hamstrings', 'soleus', 'adductors'];

/** What a protected zone leaves to do when a place has no exercise that spares it. */
const SPARING: readonly Place[] = ['front', 'twist', 'side', 'cuff'];

const STRETCHES: Record<StrengthFocus, readonly string[]> = {
  full: ['Étirement du mollet', 'Étirement fléchisseur de la hanche en fente'],
  lower: ['Étirement des ischio-jambiers', 'Étirement fessier'],
  upper: ["Étirement posture de l'enfant", 'Étirement des obliques'],
};
const WARMUPS: Record<StrengthFocus, readonly string[]> = {
  full: ['Cercles de hanche', 'Balancement des jambes avant et arrière'],
  lower: ['Cercles de hanche', 'Balancement des jambes avant et arrière'],
  upper: ['Rotation thoracique', 'Étirement chat et vache'],
};

function gearOf({ venue, owned, log, maxDumbbellKg }: StrengthAthlete): StrengthGear {
  return {
    // Nothing said of the place: loads already lifted say there is something to lift.
    gym:
      venue === 'gym' ||
      venue === 'both' ||
      (venue === null && [...log.values()].some((days) => days.some((day) => day.weightKg))),
    owned: venue === 'bodyweight' ? [] : owned,
    maxDumbbellKg,
  };
}

const LOADS = {
  needs: [['strength_dumbbells' as const, 'strength_barbell' as const]],
  gymOnly: false,
};

function hasGear({ name }: Option, athlete: StrengthAthlete): boolean {
  const exercise = libraryExercise(name);
  return exercise !== null && canDoWith(exercise, gearOf(athlete));
}

/** The most the athlete can hold for this exercise at home. */
function mostOf({ name }: Option, athlete: StrengthAthlete): number | null {
  const exercise = libraryExercise(name);
  return exercise && maxLoadKg(exercise, gearOf(athlete));
}

function isWithinReach(option: Option, athlete: StrengthAthlete, start: Date): boolean {
  if (recentDays(athlete.log, option.name, start).length > 0) {
    return true; // done lately: they can
  }
  if (option.after) {
    const { exercise, reps = 0, kg = 0 } = option.after;
    return recentDays(athlete.log, exercise, start).some(
      (day) => day.reps >= reps && (day.weightKg ?? 0) >= kg,
    );
  }
  return !(athlete.isNovice && option.novice === false);
}

const patternOf = (exercise: string) => resolveMovement({ exercise })?.pattern ?? null;

function loadsZone(exercise: string, zones: readonly SensitiveZone[]): boolean {
  return exerciseZoneConflict(exerciseLoadProfile({ exercise }), zones) !== null;
}

type Choice = { place: Place; option: Option };

function pickFor(
  place: Place,
  athlete: StrengthAthlete,
  start: Date,
  used: ReadonlySet<string>,
): Choice | null {
  const option = OPTIONS[place].findLast(
    (entry) =>
      !used.has(entry.name) &&
      hasGear(entry, athlete) &&
      isWithinReach(entry, athlete, start) &&
      !(athlete.noLoadedHinge && entry.loadedHinge) &&
      !loadsZone(entry.name, athlete.zones),
  );
  return option ? { place, option } : null;
}

/** One exercise a place, none twice; a place with nothing left takes work that spares the zone. */
function picksFor(places: readonly Place[], athlete: StrengthAthlete, start: Date): Choice[] {
  const used = new Set<string>();
  const planned = new Set(places);
  const picks: Choice[] = [];
  for (const place of places) {
    const spare = SPARING.filter((other) => !planned.has(other));
    const pick = [place, ...spare].reduce<Choice | null>(
      (found, candidate) => found ?? pickFor(candidate, athlete, start, used),
      null,
    );
    if (pick) {
      used.add(pick.option.name);
      picks.push(pick);
    }
  }
  return picks;
}

// ── Pairs ─────────────────────────────────────────────────────────────────────

/** Heavy on the back or the grip: two of them in turn and neither is done well. */
const TIRES_BACK_OR_GRIP: ReadonlySet<MovementPattern> = new Set([
  'HINGE',
  'HINGE_UNILATERAL',
  'HORIZONTAL_PULL',
  'VERTICAL_PULL',
  'CARRY',
]);
/** The trunk holds these up: tiring it in between makes them unsafe. */
const NEEDS_A_FRESH_TRUNK: ReadonlySet<MovementPattern> = new Set(['SQUAT', 'HINGE']);
const PUSHES: ReadonlySet<MovementPattern> = new Set(['HORIZONTAL_PUSH', 'VERTICAL_PUSH']);
const PULLS: ReadonlySet<MovementPattern> = new Set(['HORIZONTAL_PULL', 'VERTICAL_PULL']);

/**
 * Whether two exercises can be done in turn: opposing or distant muscles keep the volume and save
 * the time, the same muscle twice loses it (Zhang et al. 2025).
 */
export function canPair(a: string, b: string): boolean {
  const [first, second] = [patternOf(a), patternOf(b)];
  if (!first || !second) {
    return false;
  }
  const has = (set: ReadonlySet<MovementPattern>, other: ReadonlySet<MovementPattern>) =>
    (set.has(first) && other.has(second)) || (set.has(second) && other.has(first));
  if (has(PUSHES, PULLS)) {
    return true;
  }
  if (TIRES_BACK_OR_GRIP.has(first) && TIRES_BACK_OR_GRIP.has(second)) {
    return false;
  }
  const isCore = (exercise: string) => resolveMovement({ exercise })?.intent === 'CORE';
  if (
    (NEEDS_A_FRESH_TRUNK.has(first) && isCore(b)) ||
    (NEEDS_A_FRESH_TRUNK.has(second) && isCore(a))
  ) {
    return false;
  }
  const groups = new Set(exerciseLoadProfile({ exercise: a }).groups);
  return !exerciseLoadProfile({ exercise: b }).groups.some((group) => groups.has(group));
}

/** Each exercise with the next one it goes with, or alone; the order stays the session's. */
function paired(picks: readonly Choice[]): Choice[][] {
  const left = [...picks];
  const groups: Choice[][] = [];
  while (left.length > 0) {
    const first = left.shift()!;
    const partner = left.findIndex((other) => canPair(first.option.name, other.option.name));
    groups.push(partner >= 0 ? [first, ...left.splice(partner, 1)] : [first]);
  }
  return groups;
}

// ── Doses ─────────────────────────────────────────────────────────────────────

const COPY = {
  fr: {
    reserve: (n: number) => `${n} répétitions en réserve.`,
    choose: 'Choisis ta charge.',
    addLoad: 'Ajoute une charge légère.',
    ramp: 'D’abord 2 séries plus légères.',
    next: 'Enchaîne avec l’exercice suivant.',
    slow: 'Descends en 3 s.',
    jumps: 'Petits rebonds, chevilles fermes. Arrête si tu as mal.',
  },
  en: {
    reserve: (n: number) => `${n} repetitions in reserve.`,
    choose: 'Pick your load.',
    addLoad: 'Add a light load.',
    ramp: '2 lighter sets first.',
    next: 'Go straight to the next exercise.',
    slow: 'Lower for 3 s.',
    jumps: 'Small bounces, firm ankles. Stop if it hurts.',
  },
} satisfies Record<AthleteLocale, unknown>;

/** Seconds between the two of a pair, after an accessory, and after a heavy set done alone. */
const REST = { between: 30, accessory: 60, heavy: 150, heavyPair: 105 };

/** At the heaviest dumbbell and this many repetitions, a slow way down is the load left to add. */
const SLOW_FROM_REPS = 12;
const SLOW_PLACES: ReadonlySet<Place> = new Set(['calves', 'soleus', 'hamstrings']);

function written(
  exercise: string,
  shape: Pick<EngineStrengthSet, 'sets' | 'reps' | 'restSec'> & Partial<EngineStrengthSet>,
): EngineStrengthSet {
  const movement = resolveMovement({ exercise });
  return {
    exercise,
    exerciseCatalogId: libraryExercise(exercise)?.catalogId ?? undefined,
    intent: (movement?.intent ?? 'STRENGTH') as EngineStrengthSet['intent'],
    pattern: movement?.pattern ?? null,
    durationSec: null,
    weightKg: null,
    perSide: movement?.unilateral ?? false,
    restMode: 'time',
    notes: null,
    group: null,
    ...shape,
  };
}

function setsOf(place: Place, { dose, focus }: StrengthRequest, athlete: StrengthAthlete): number {
  if (MAIN.has(place)) {
    return focus === 'upper' ? Math.min(dose.sets, 3) : dose.sets;
  }
  return Math.max(2, Math.min(dose.sets, 3) + athlete.setsDelta);
}

type Turn = { group: string | null; isLast: boolean };

function restAfter(isHeavy: boolean, { group, isLast }: Turn): number {
  if (group && !isLast) {
    return REST.between;
  }
  if (!isHeavy) {
    return REST.accessory;
  }
  return group ? REST.heavyPair : REST.heavy;
}

function dosed(
  { place, option }: Choice,
  request: StrengthRequest,
  athlete: StrengthAthlete,
  context: { sets: number; group: string | null; isLast: boolean; isFirstLift: boolean },
): EngineStrengthSet {
  const { dose, start, locale } = request;
  const text = COPY[locale] ?? COPY.fr;
  const days = recentDays(athlete.log, option.name, start);
  const [last] = days;
  // A bodyweight exercise the athlete already loads keeps its load.
  const isLoaded =
    !option.hold && takesLoad(option.name) && (!option.reps || Boolean(last?.weightKg));
  const isTopped = !isLoaded && option.reps !== undefined && (last?.reps ?? 0) >= option.reps[1];
  const reps = MAIN.has(place) ? dose.reps : Math.max(ACCESSORY_REPS, dose.reps);
  const { weightKg, ...loaded } = isLoaded
    ? nextLoadedSet(days, { ...dose, reps }, start, mostOf(option, athlete))
    : { weightKg: null, reps, isAtMost: false };
  const isHeavy = isLoaded && MAIN.has(place);
  const repsOf = () => {
    if (option.hold) {
      return 0;
    }
    return option.reps && !isLoaded ? nextReps(days, option.reps, start, dose.deload) : loaded.reps;
  };
  const notes = [
    isLoaded || option.reps ? text.reserve(dose.reserve) : null,
    isLoaded && weightKg === null ? text.choose : null,
    isTopped && canDoWith(LOADS, gearOf(athlete)) ? text.addLoad : null,
    context.isFirstLift && isHeavy ? text.ramp : null,
    SLOW_PLACES.has(place) || (loaded.isAtMost && loaded.reps >= SLOW_FROM_REPS) ? text.slow : null,
    context.group && !context.isLast ? text.next : null,
  ].filter(Boolean);
  return written(option.name, {
    sets: context.sets,
    reps: repsOf(),
    durationSec: option.hold ? nextHoldSec(days, option.hold, start, dose.deload) : null,
    weightKg,
    restSec: restAfter(isHeavy, context),
    notes: notes.join(' ') || null,
    group: context.group,
  });
}

/** The jumps before the lifts: for a runner who is no novice, with nothing sore below the hip. */
function jumpSets(request: StrengthRequest, athlete: StrengthAthlete): EngineStrengthSet[] {
  const { dose, focus, sparesLegs, locale } = request;
  const name = 'Sauts de cheville';
  if (
    !dose.jumps ||
    focus === 'upper' ||
    sparesLegs ||
    !athlete.runs ||
    athlete.noJumps ||
    athlete.isNovice ||
    [...athlete.zones, ...athlete.easing].some((zone) =>
      zone.groups.some((group) => group === 'lower legs' || group === 'upper legs'),
    )
  ) {
    return [];
  }
  return [
    written(name, {
      ...dose.jumps,
      restSec: REST.accessory,
      notes: (COPY[locale] ?? COPY.fr).jumps,
    }),
  ];
}

const mobility = (exercise: string, reps: number, durationSec: number | null) =>
  written(exercise, { sets: 1, reps, durationSec, restSec: 10 });

function placesOf(request: StrengthRequest, athlete: StrengthAthlete): Place[] {
  const { focus, addsLegs, sparesLegs, dose } = request;
  const extras = dose.upkeep ? 0 : athlete.extras;
  const legs = focus === 'upper' && addsLegs && !sparesLegs ? LEG_ACCESSORIES : [];
  return [...SESSIONS[focus], ...legs, ...EXTRAS[focus].slice(0, extras)];
}

/**
 * The session, its last pairs left out until it holds in the day's minutes: what comes first is
 * what matters most. `minutesOf` is the Gate's own reading of a prescription's length.
 */
export function buildStrengthSession(
  request: StrengthRequest,
  athlete: StrengthAthlete,
  minutesOf: (sets: readonly EngineStrengthSet[]) => number,
): EngineStrengthSet[] {
  const groups = paired(picksFor(placesOf(request, athlete), athlete, request.start));
  const compose = (kept: readonly Choice[][]): EngineStrengthSet[] => [
    ...WARMUPS[request.focus].map((name) => mobility(name, 10, null)),
    ...jumpSets(request, athlete),
    ...kept.flatMap((group, index) => {
      // Partners go round together: as many sets of one as of the other.
      const sets = Math.min(...group.map(({ place }) => setsOf(place, request, athlete)));
      return group.map((pick, position) =>
        dosed(pick, request, athlete, {
          sets,
          group: group.length > 1 ? String.fromCharCode(65 + index) : null,
          isLast: position === group.length - 1,
          isFirstLift: index === 0 && position === 0,
        }),
      );
    }),
    ...(athlete.stretchesApart ? [] : STRETCHES[request.focus]).map((name) =>
      mobility(name, 0, 45),
    ),
  ];
  let kept = groups;
  while (kept.length > 1 && request.maxMinutes && minutesOf(compose(kept)) > request.maxMinutes) {
    kept = kept.slice(0, -1);
  }
  return compose(kept);
}
