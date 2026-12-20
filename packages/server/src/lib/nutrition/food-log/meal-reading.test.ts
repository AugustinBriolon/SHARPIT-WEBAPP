import { describe, expect, it } from 'vitest';
import {
  activityEndMinute,
  mealReading,
  sessionNearMeal,
  type MealReadingInput,
} from './meal-reading';

const base: MealReadingInput = {
  meal: { kcal: 800, protein: 40, carbs: 90 },
  targets: { kcal: 2500, proteinG: 150 },
  eaten: { protein: 50 },
  session: null,
};

describe('mealReading', () => {
  it.each<[string, Partial<MealReadingInput>, string[]]>([
    [
      'both targets known, protein still to find',
      {},
      [
        "Ce repas couvre 32 % de ta cible d'énergie du jour et 27 % de ta cible de protéines.",
        "Avec ce repas, il te reste 60 g de protéines à trouver aujourd'hui.",
      ],
    ],
    ['no target known, no session', { targets: { kcal: null, proteinG: null } }, []],
    [
      'only the energy target',
      { targets: { kcal: 2000, proteinG: null } },
      ["Ce repas couvre 40 % de ta cible d'énergie du jour."],
    ],
    [
      'only the protein target',
      { targets: { kcal: null, proteinG: 160 } },
      [
        'Ce repas couvre 25 % de ta cible de protéines du jour.',
        "Avec ce repas, il te reste 70 g de protéines à trouver aujourd'hui.",
      ],
    ],
    [
      'nothing left: the target is reached exactly',
      { eaten: { protein: 110 } },
      [
        "Ce repas couvre 32 % de ta cible d'énergie du jour et 27 % de ta cible de protéines.",
        'Avec ce repas, ta cible de protéines du jour est atteinte.',
      ],
    ],
    [
      'target exceeded',
      { eaten: { protein: 130 } },
      [
        "Ce repas couvre 32 % de ta cible d'énergie du jour et 27 % de ta cible de protéines.",
        'Avec ce repas, tu dépasses ta cible de protéines du jour de 20 g.',
      ],
    ],
    [
      'a session in two and a half hours, no target',
      {
        targets: { kcal: null, proteinG: null },
        session: { timing: 'before', startsInMinutes: 150 },
      },
      ['Ta séance commence dans 2 h 30 : ce repas apporte 90 g de glucides.'],
    ],
    [
      'a session in 45 minutes',
      {
        targets: { kcal: null, proteinG: null },
        session: { timing: 'before', startsInMinutes: 45 },
      },
      ['Ta séance commence dans 45 min : ce repas apporte 90 g de glucides.'],
    ],
    [
      'a session in two hours and five minutes',
      {
        targets: { kcal: null, proteinG: null },
        session: { timing: 'before', startsInMinutes: 125 },
      },
      ['Ta séance commence dans 2 h 05 : ce repas apporte 90 g de glucides.'],
    ],
    [
      'a session just done',
      { targets: { kcal: null, proteinG: null }, session: { timing: 'after' } },
      ['Tu as fini ta séance il y a moins de deux heures : ce repas apporte 90 g de glucides.'],
    ],
    [
      'a meal without carbohydrates says nothing of the session',
      {
        meal: { kcal: 300, protein: 40, carbs: 0.2 },
        targets: { kcal: null, proteinG: null },
        session: { timing: 'after' },
      },
      [],
    ],
    ['a zero target is no target', { targets: { kcal: 0, proteinG: 0 } }, []],
    [
      'a share under one percent is not a sentence',
      { meal: { kcal: 5, protein: 0, carbs: 1 }, targets: { kcal: 2500, proteinG: null } },
      [],
    ],
  ])('%s', (_case, change, expected) => {
    expect(mealReading({ ...base, ...change })).toEqual(expected);
  });

  it('never writes more than three sentences', () => {
    const sentences = mealReading({ ...base, session: { timing: 'before', startsInMinutes: 60 } });
    expect(sentences).toHaveLength(3);
    expect(sentences[2]).toBe('Ta séance commence dans 1 h : ce repas apporte 90 g de glucides.');
  });
});

describe('sessionNearMeal', () => {
  const noon = 12 * 60;
  /** A session planned at `startMinute`; done when `endedMinute` is given (null: no activity). */
  const session = (startMinute: number | null, endedMinute?: number | null) => ({
    startMinute,
    completed: endedMinute !== undefined,
    endedMinute: endedMinute ?? null,
  });

  it.each([
    [
      'the next session within four hours',
      [session(noon + 240)],
      { timing: 'before', startsInMinutes: 240 },
    ],
    ['not one starting later', [session(noon + 241)], null],
    ['not one already started', [session(noon - 10)], null],
    [
      'the nearest of two',
      [session(noon + 200), session(noon + 90)],
      { timing: 'before', startsInMinutes: 90 },
    ],
    [
      'one whose activity ended within two hours',
      [session(noon - 180, noon - 120)],
      { timing: 'after' },
    ],
    ['not one whose activity ended earlier', [session(noon - 200, noon - 121)], null],
    // Planned 11:00 for an hour, done at 07:00: the plan says « just ended », the activity does not.
    ['not one done hours before its planned time', [session(noon - 60, 8 * 60)], null],
    [
      'one planned for tonight and done this morning',
      [session(18 * 60, noon - 30)],
      { timing: 'after' },
    ],
    ['not one planned earlier and never done', [session(noon - 90)], null],
    ['not one done without a linked activity', [session(noon - 90, null)], null],
    ['not a session without a time', [session(null)], null],
    ['not an activity dated after now', [session(noon - 60, noon + 30)], null],
    [
      'the one to come before the one done',
      [session(noon - 90, noon - 30), session(noon + 60)],
      { timing: 'before', startsInMinutes: 60 },
    ],
    ['no session', [], null],
  ])('reads %s', (_case, sessions, expected) => {
    expect(sessionNearMeal(sessions, noon)).toEqual(expected);
  });
});

describe('activityEndMinute', () => {
  const dayStart = new Date('2026-12-20T00:00:00.000Z');

  it("reads the activity's own clock, not the plan's", () => {
    const activity = { date: new Date('2026-12-20T07:00:00.000Z'), duration: 3_600 };
    expect(activityEndMinute(activity, dayStart)).toBe(8 * 60);
  });

  it('places an activity of the day before ahead of midnight', () => {
    const activity = { date: new Date('2026-12-19T22:00:00.000Z'), duration: 1_800 };
    expect(activityEndMinute(activity, dayStart)).toBe(-90);
  });

  it('knows no end without an activity or its duration', () => {
    expect(activityEndMinute(null, dayStart)).toBeNull();
    expect(activityEndMinute({ date: dayStart, duration: null }, dayStart)).toBeNull();
  });
});
