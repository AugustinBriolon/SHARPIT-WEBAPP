import { describe, expect, it } from 'vitest';
import { classifyCoachIntent, coachRequestScope } from './coach-request-scope';
import {
  MEAL_READ_BUDGET_MS,
  isMealThread,
  lastQuestionPhoto,
  mealPartAsText,
  mealPhotoInstructions,
  mealPhotoScope,
  mealSummary,
  readsAsMealPhoto,
} from './coach-meal-photo';

const JPEG = 'data:image/jpeg;base64,AAAA';

const lentils = {
  dishes: [
    {
      name: 'Lentilles aux carottes',
      items: [
        {
          name: 'Lentilles vertes cuites',
          grams: 200,
          kcal: 232,
          protein: 18,
          carbs: 34.6,
          fat: 1,
        },
        { name: 'Carotte cuite', grams: 60, kcal: 13.2, protein: 0.4, carbs: 2.4, fat: 0.1 },
      ],
    },
  ],
};

const question = (parts: unknown[]) => [
  { role: 'assistant', parts: [{ type: 'text', text: 'Bonjour' }] },
  { role: 'user', parts },
];

describe('coach meal photo (ADR-219)', () => {
  it('reads the photo and words of the question being answered', () => {
    expect(
      lastQuestionPhoto(
        question([
          { type: 'file', mediaType: 'image/jpeg', url: JPEG },
          { type: 'text', text: 'Décris moi mon repas' },
        ]),
      ),
    ).toEqual({ photo: JPEG, words: 'Décris moi mon repas' });
  });

  it('reads nothing when the last turn has no JPEG, or is not the athlete’s', () => {
    expect(lastQuestionPhoto(question([{ type: 'text', text: 'Et ça ?' }]))).toBeNull();
    expect(
      lastQuestionPhoto(question([{ type: 'file', url: 'data:image/png;base64,AAAA' }])),
    ).toBeNull();
    expect(
      lastQuestionPhoto([{ role: 'assistant', parts: [{ type: 'file', url: JPEG }] }]),
    ).toBeNull();
  });

  it('reads the recorded questions as meals, a pain or a watch screen as not', () => {
    expect(readsAsMealPhoto('nutrition', 'Décris moi mon repas')).toBe(true);
    expect(readsAsMealPhoto('nutrition', 'Ajoute 200g de lentilles à mon déjeuner')).toBe(true);
    expect(readsAsMealPhoto('general', 'Et ça ?')).toBe(true);
    expect(readsAsMealPhoto('general', 'Que vois-tu sur cette photo ?')).toBe(true);
    expect(readsAsMealPhoto('general', "Qu'en penses-tu de l'écran de ma montre ?")).toBe(false);
    expect(readsAsMealPhoto('recovery', 'Ma douleur au genou')).toBe(false);
    expect(readsAsMealPhoto('session', 'Ma course de ce matin')).toBe(false);
  });

  it('opens one tool, follow-ups, and none of the day’s verdict', () => {
    const scope = mealPhotoScope(coachRequestScope('general'));
    expect(scope.tools).toEqual(['suggestFollowUps']);
    expect(scope.intent).toBe('nutrition');
    expect(scope.readsAgenda).toBe(false);
    expect(scope.sections?.has('nutrition')).toBe(true);
    expect(scope.sections?.has('decision')).toBe(false);
  });

  it('sums the meal for the prompt and for later turns', () => {
    const summary = mealSummary(lentils);
    expect(summary).toContain('Lentilles vertes cuites ≈ 200 g : 232 kcal');
    expect(summary).toContain('Total ≈ 245 kcal, protéines 18 g, glucides 37 g, lipides 1 g.');
    expect(mealPartAsText(lentils)).toMatch(/^\[Carte repas montrée à l'athlète\]/);
    expect(mealPartAsText({})).toBeUndefined();
    expect(mealPartAsText(null)).toBeUndefined();
  });

  it('tells the coach the card is shown and not to talk training', () => {
    const text = mealPhotoInstructions(lentils);
    expect(text).toContain('la carte est déjà affichée');
    expect(text).toContain('Ne parle pas de forme du jour');
    expect(text).toContain("N'appelle aucun autre outil que suggestFollowUps");
  });
});

/**
 * The athlete's conversation of 2026-12-20 (12:46–12:50), replayed through the routing: each
 * real question, the route it took then, the route it takes now.
 */
describe('the recorded conversation of 2026-12-20, routed again', () => {
  const route = (text: string, photo: boolean) => {
    const intent = classifyCoachIntent({ lastUserText: text, hasPhoto: photo });
    return { intent, readsMeal: photo && readsAsMealPhoto(intent, text) };
  };

  it('reads each photo of food as a meal first', () => {
    expect(route('Décris moi ce repas', true)).toEqual({ intent: 'nutrition', readsMeal: true });
    expect(route('Estime le nb de calorie de ce repas', true)).toEqual({
      intent: 'nutrition',
      readsMeal: true,
    });
  });

  it('keeps « estimate the calories » in nutrition', () => {
    expect(route('Estime le nb de calories', false).intent).toBe('nutrition');
  });

  it('sends « ajoute ça à mon déjeuner » to the food log, not the calendar (was planning)', () => {
    expect(route('Ajoute ça à mon déjeuner du jour', false).intent).toBe('nutrition');
    expect(route('Ajoute une séance de vélo avant le déjeuner', false).intent).toBe('planning');
  });

  it('hands later turns the per-100 g figures a logFoods needs', () => {
    const summary = mealSummary({
      dishes: [
        {
          name: 'Poêlée',
          items: [
            {
              name: 'Chou blanc cuit',
              grams: 150,
              kcal: 33,
              protein: 2,
              carbs: 5,
              fat: 0.3,
              per100g: { kcal: 22, protein: 1.3, carbs: 3.3, fat: 0.2 },
            },
          ],
        },
      ],
    });
    expect(summary).toContain('(100 g : 22 kcal, P 1.3, G 3.3, L 0.2)');
  });
});

/** The second conversation of 2026-12-20 (13:52–13:55), after the deploy: a tiramisu. */
describe('the tiramisu conversation of 2026-12-20, routed again', () => {
  const mealAnswer = [
    { role: 'user', parts: [{ type: 'text', text: 'Décris-moi ce dessert' }] },
    {
      role: 'assistant',
      parts: [
        { type: 'data-meal', data: { dishes: [] } },
        { type: 'text', text: '…' },
      ],
    },
  ];

  it('reads « Décris-moi ce dessert » as food', () => {
    expect(classifyCoachIntent({ lastUserText: 'Décris-moi ce dessert', hasPhoto: true })).toBe(
      'nutrition',
    );
  });

  it('keeps the correction that follows a meal card on the meal', () => {
    expect(isMealThread(mealAnswer)).toBe(true);
    expect(
      classifyCoachIntent({ lastUserText: "Non c'est un tiramisu maison", isMealThread: true }),
    ).toBe('nutrition');
    // Words of their own still lead: a training question after a meal card is not about the meal.
    expect(
      classifyCoachIntent({ lastUserText: 'Et ma séance de demain ?', isMealThread: true }),
    ).not.toBe('nutrition');
    expect(isMealThread([{ role: 'assistant', parts: [{ type: 'text', text: 'Bonjour' }] }])).toBe(
      false,
    );
  });

  it('waits at most 12 s for the read before the coach answers without it', () => {
    expect(MEAL_READ_BUDGET_MS).toBe(12_000);
  });
});
