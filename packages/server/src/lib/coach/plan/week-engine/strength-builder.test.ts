import { describe, expect, it } from 'vitest';
import { withProgrammes } from './programme-sets';
import type { GateContext } from '@sharpit/app/lib/plan-gate/types';
import { exerciseLoadProfile } from '@sharpit/app/lib/physical-health/exercise-load-profile';
import {
  exerciseZoneConflict,
  sensitiveZonesFrom,
} from '@sharpit/app/lib/physical-health/sensitive-zones';
import { baseContext } from '@sharpit/server/lib/plan-gate/test-fixtures';
import type { LiftDay } from '@sharpit/server/lib/strength/exercise-history';
import { canDoWith, libraryExercise } from '@sharpit/app/lib/exercises/library';
import {
  mobilitySession,
  strengthMinutes,
  type EngineStrengthSet,
  type StrengthFocus,
} from './session-library';
import {
  buildStrengthSession,
  canPair,
  type StrengthAthlete,
  type StrengthRequest,
} from './strength-builder';
import { strengthDose } from './strength-dose';
import { nextLoadedSet, nextLoadKg, nextReps, strengthLog } from './strength-progression';

const START = new Date(2026, 6, 20); // Monday
const lift = (daysAgo: number, change: Partial<LiftDay> = {}): LiftDay => ({
  date: new Date(START.getTime() - daysAgo * 86_400_000).toISOString().slice(0, 10),
  exercise: 'Squat gobelet',
  exerciseCatalogId: null,
  sets: 3,
  reps: 8,
  weightKg: 20,
  durationSec: null,
  rpe: null,
  ...change,
});

const ATHLETE: StrengthAthlete = {
  venue: 'gym',
  owned: [],
  log: new Map(),
  zones: [],
  easing: [],
  isNovice: false,
  setsDelta: 0,
  extras: 0,
  runs: true,
};

function build(athlete: Partial<StrengthAthlete> = {}, request: Partial<StrengthRequest> = {}) {
  return buildStrengthSession(
    {
      focus: 'full',
      dose: strengthDose(baseContext(), START, 'BASE'),
      sparesLegs: false,
      addsLegs: true,
      start: START,
      maxMinutes: null,
      locale: 'fr',
      ...request,
    },
    { ...ATHLETE, ...athlete },
    strengthMinutes,
  );
}
const names = (sets: readonly EngineStrengthSet[]) => sets.map((set) => set.exercise);
const find = (sets: readonly EngineStrengthSet[], name: string) =>
  sets.find((set) => set.exercise === name);
const DOSE = { reps: 8, reserve: 2, deload: false };

describe('the next load', () => {
  it('goes up a little when the last sets held, never past the best by more than the Gate takes', () => {
    expect(nextLoadKg([lift(7, { weightKg: 60 })], DOSE, START)).toBe(61.5);
    expect(nextLoadKg([lift(7, { weightKg: 60, rpe: 5 })], DOSE, START)).toBe(63);
  });

  it('converts the load to the repetitions of the week', () => {
    const heavy = nextLoadKg([lift(7, { weightKg: 60 })], { ...DOSE, reps: 5 }, START)!;
    expect(heavy).toBeGreaterThan(61.5);
    expect(heavy).toBeLessThanOrEqual(63);
  });

  it('comes down when dropped for three weeks, or at the limit twice running', () => {
    expect(nextLoadKg([lift(30, { weightKg: 60 })], DOSE, START)).toBe(54);
    const limit = [lift(3, { weightKg: 60, rpe: 10 }), lift(10, { weightKg: 60, rpe: 10 })];
    expect(nextLoadKg(limit, DOSE, START)).toBe(54);
    expect(nextLoadKg(limit.slice(0, 1), DOSE, START)).toBeLessThan(60);
  });

  it('does not climb in a light week, and says nothing of a load never lifted', () => {
    expect(nextLoadKg([lift(7)], { ...DOSE, deload: true }, START)).toBe(20);
    expect(nextLoadKg([], DOSE, START)).toBeNull();
    expect(nextLoadKg([lift(7, { weightKg: null })], DOSE, START)).toBeNull();
  });

  it('adds a repetition at a time without a load, inside the range', () => {
    const push = (reps: number, daysAgo = 7) => [lift(daysAgo, { reps, weightKg: null })];
    expect(nextReps(push(10), [8, 15], START, false)).toBe(11);
    expect(nextReps(push(15), [8, 15], START, false)).toBe(15);
    expect(nextReps(push(10), [8, 15], START, true)).toBe(10);
    expect(nextReps(push(14, 40), [8, 15], START, false)).toBe(8);
  });
});

describe('stretches of their own evenings (ADR-268)', () => {
  it('ends with the last lift when stretching is done apart, its warm-up untouched', () => {
    const isHeld = ({ intent, reps }: EngineStrengthSet) => intent === 'MOBILITY' && reps === 0;
    expect(build().filter(isHeld)).toHaveLength(2);
    const apart = build({ stretchesApart: true });
    expect(apart.filter(isHeld)).toEqual([]);
    expect(apart.at(-1)?.intent).not.toBe('MOBILITY');
    const added = [{ ...apart.at(-1)!, exercise: 'Pont fessier', intent: 'MOBILITY' as const }];
    expect(names(withProgrammes(apart, added))).toEqual([...names(apart), 'Pont fessier']);
  });
});

describe('a load that cannot rise', () => {
  const HEAVY = { reps: 5, reserve: 2, deload: false };

  it('is made up for in repetitions: five at a weight lifted twelve times train nothing', () => {
    // The athlete's own goblet squat, 2026-12-16: 12 at 20 kg.
    expect(nextLoadedSet([lift(15, { reps: 12 })], HEAVY, START, null)).toEqual({
      weightKg: 21,
      reps: 9,
      isAtMost: false,
    });
  });

  it('never passes the heaviest dumbbell, and gains a repetition a time at it', () => {
    const at = (reps: number) => [lift(7, { reps, weightKg: 21 })];
    expect(nextLoadedSet(at(9), HEAVY, START, 21)).toMatchObject({ weightKg: 21, reps: 10 });
    expect(nextLoadedSet(at(15), HEAVY, START, 21)).toMatchObject({ weightKg: 21, reps: 15 });
    expect(nextLoadedSet(at(12), { ...HEAVY, deload: true }, START, 21).reps).toBe(5);
    expect(nextLoadedSet([], HEAVY, START, 21)).toMatchObject({ weightKg: null, reps: 10 });
  });

  it('is written slow once the repetitions are many', () => {
    const log = strengthLog([lift(7, { reps: 13, weightKg: 21 })]);
    const home = { venue: 'home' as const, owned: ['strength_dumbbells' as const], log };
    const squat = find(build({ ...home, maxDumbbellKg: 21 }), 'Squat gobelet');
    expect(squat).toMatchObject({ weightKg: 21, reps: 14 });
    expect(squat?.notes).toContain('Descends en 3 s');
    // In a gym nothing holds it back.
    expect(find(build({ log, maxDumbbellKg: 10 }), 'Squat gobelet')?.weightKg).toBeGreaterThan(21);
  });
});

describe('the dose of a week', () => {
  const plan = (weeks: [GateContext['planWeeks'][number]['phase'], number][]) =>
    baseContext({
      planWeeks: weeks.map(([phase, targetLoad], i) => ({
        weekStart: new Date(2026, 6, 20 - 7 * (weeks.length - 1 - i)),
        phase,
        targetLoad,
      })),
    });

  it('goes from volume to heavy in the base, then keeps it near the race', () => {
    const early = strengthDose(plan([['BASE', 200]]), START, 'BASE');
    const late = strengthDose(plan(Array(5).fill(['BASE', 200])), START, 'BASE');
    const taper = strengthDose(baseContext(), START, 'TAPER');
    expect([early.reps, late.reps, taper.reps]).toEqual([8, 5, 3]);
    expect(late.reserve).toBeLessThan(early.reserve);
    expect(taper.sets).toBeLessThan(late.sets);
  });

  it('takes two sets in five off in the light week of a block', () => {
    const light = strengthDose(
      plan([...Array(5).fill(['BASE', 200]), ['BASE', 140]]),
      START,
      'BASE',
    );
    expect(light).toMatchObject({ deload: true, sets: 2, reserve: 3 });
  });
});

describe('a strength session', () => {
  it('starts from what the athlete lifted, whatever they called it', () => {
    const log = strengthLog([lift(9, { exercise: 'Gobelet Squat (Tempo lent)', weightKg: 22.5 })]);
    expect(find(build({ log }), 'Squat gobelet')?.weightKg).toBe(23);
    expect(find(build(), 'Squat gobelet')).toMatchObject({ weightKg: null });
    expect(find(build(), 'Squat gobelet')?.notes).toContain('Choisis ta charge');
  });

  it('asks only for gear the athlete has', () => {
    const bare = names(build({ venue: 'bodyweight', owned: ['strength_dumbbells'] }));
    expect(bare).toContain('Fente bulgare');
    expect(bare.join()).not.toMatch(/haltère|gobelet|roumain|Pallof|face|australien/);
    const rings = names(build({ venue: 'home', owned: ['strength_rings'] }));
    expect(rings).toContain('Tirage horizontal aux anneaux');
    expect(rings).not.toContain('Squat gobelet');
  });

  it('writes only library exercises the gear allows, with their picture', () => {
    const homes: StrengthAthlete['owned'][] = [
      [],
      ['strength_dumbbells', 'strength_bands', 'strength_rings', 'strength_trx'],
      ['strength_dumbbells', 'strength_barbell', 'strength_bench', 'strength_pullup_bar'],
    ];
    for (const owned of homes) {
      for (const focus of ['full', 'lower', 'upper'] as StrengthFocus[]) {
        const sets = build({ venue: 'home', owned, extras: 2 }, { focus });
        for (const { exercise, exerciseCatalogId } of [...sets, ...mobilitySession()]) {
          const entry = libraryExercise(exercise);
          expect(entry, exercise).not.toBeNull();
          expect(canDoWith(entry!, { gym: false, owned }), exercise).toBe(true);
          expect(exerciseCatalogId ?? entry!.catalogId, exercise).toBe(entry!.catalogId);
        }
      }
    }
    const spine = mobilitySession('spine').map(({ exercise }) => libraryExercise(exercise));
    expect(spine).not.toContain(null);
  });

  it('shows dumbbells, not a barbell, to who trains at home with dumbbells', () => {
    const home = names(build({ venue: 'home', owned: ['strength_dumbbells'] }));
    expect(home).toEqual(
      expect.arrayContaining(['Rowing haltère', 'Soulevé de terre roumain avec haltères']),
    );
  });

  it('moves to a harder exercise once the one before is mastered', () => {
    const at = (reps: number) =>
      names(
        build({
          venue: 'bodyweight',
          log: strengthLog([lift(7, { exercise: 'Fente bulgare', reps, weightKg: null })]),
        }),
      );
    expect(at(9)).not.toContain('Pistol squat');
    expect(at(12)).toContain('Pistol squat');
    const strong = strengthLog([lift(7, { weightKg: 32 })]);
    expect(names(build({ log: strong }))).toContain('Squat avec barre');
  });

  it('pairs what rests one another, as many sets of each', () => {
    expect(canPair('Pompe', 'Rowing haltère')).toBe(true);
    expect(canPair('Squat gobelet', 'Rowing haltère')).toBe(true);
    expect(canPair('Squat gobelet', 'Fente bulgare')).toBe(false);
    expect(canPair('Soulevé de terre roumain', 'Rowing haltère')).toBe(false);
    expect(canPair('Squat avec barre', 'Planche')).toBe(false);
    for (const focus of ['full', 'lower', 'upper'] as StrengthFocus[]) {
      const sets = build({ extras: 2 }, { focus });
      const letters = new Set(sets.flatMap((set) => set.group ?? []));
      expect(letters.size).toBeGreaterThan(0);
      for (const letter of letters) {
        const pair = sets.filter((set) => set.group === letter);
        expect(pair).toHaveLength(2);
        expect(sets.indexOf(pair[1])).toBe(sets.indexOf(pair[0]) + 1);
        expect(canPair(pair[0].exercise, pair[1].exercise)).toBe(true);
        expect(pair[0].sets).toBe(pair[1].sets);
      }
      expect(new Set(names(sets)).size).toBe(sets.length);
    }
  });

  it('jumps before lifting, and only when the legs can take it', () => {
    const jump = 'Sauts de cheville';
    const session = names(build());
    expect(session.indexOf(jump)).toBeLessThan(session.indexOf('Squat gobelet'));
    const calf = sensitiveZonesFrom([
      {
        bodyRegion: 'Mollet',
        type: 'PAIN',
        status: 'ACTIVE',
        severity: 4,
        affectsTraining: true,
        side: 'LEFT',
      },
    ] as never);
    for (const athlete of [
      { isNovice: true },
      { runs: false },
      { easing: calf },
      { zones: calf },
    ]) {
      expect(names(build(athlete))).not.toContain(jump);
    }
  });

  it('loads no protected zone, and still fills the session', () => {
    const knee = sensitiveZonesFrom([
      {
        bodyRegion: 'Genou',
        type: 'PAIN',
        status: 'ACTIVE',
        severity: 5,
        affectsTraining: true,
        side: 'RIGHT',
      },
    ] as never);
    const sets = build({ zones: knee });
    expect(sets.every((set) => !exerciseZoneConflict(exerciseLoadProfile(set), knee))).toBe(true);
    expect(sets.filter((set) => set.pattern).length).toBeGreaterThanOrEqual(4);
  });

  it('leaves the legs out when another session of the week has them', () => {
    const sets = build({}, { focus: 'upper', sparesLegs: true });
    expect(sets.some((set) => /CALF|SQUAT|HINGE|KNEE|HIP/.test(set.pattern ?? ''))).toBe(false);
  });

  it('drops its last pairs, never its first, to hold in a short day', () => {
    const sets = build({}, { maxMinutes: 30 });
    expect(strengthMinutes(sets)).toBeLessThanOrEqual(30);
    expect(names(sets)).toContain('Squat gobelet');
  });
});
