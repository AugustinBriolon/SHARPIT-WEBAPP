import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  coherentPer100g,
  countryCode,
  foodDescribeRequestSchema,
  foodDescribeResultSchema,
  foodEmoji,
  MEAL_PHOTO_PREFIX,
  partialDishes,
  portionFromPer100g,
  readDishes,
} from './food-describe-schema';
import { COACH_PHOTO_LIMITS } from '@sharpit/server/lib/coach/chat/coach-chat-photos';

describe('foodDescribeRequestSchema', () => {
  it('rejects a description too short to name a food', () => {
    expect(foodDescribeRequestSchema.safeParse({ description: 'ab' }).success).toBe(false);
  });

  it('accepts a dish named in one word', () => {
    expect(foodDescribeRequestSchema.safeParse({ description: 'pizza' }).success).toBe(true);
  });

  it('accepts a meal description', () => {
    const parsed = foodDescribeRequestSchema.safeParse({
      description: 'Faux-filet 300 g, frites et brocolis',
    });
    expect(parsed.success).toBe(true);
  });
});

describe('foodDescribeRequestSchema · photo', () => {
  const photo = `${MEAL_PHOTO_PREFIX}AAAA`;

  it('accepts a photo alone, and a photo with words', () => {
    expect(foodDescribeRequestSchema.safeParse({ photo }).success).toBe(true);
    expect(foodDescribeRequestSchema.parse({ photo, description: ' la moitié ' })).toEqual({
      photo,
      description: 'la moitié',
    });
  });

  it('drops words too short to name a food beside a photo, and refuses them alone', () => {
    expect(foodDescribeRequestSchema.parse({ photo, description: 'ab' }).description).toBe(
      undefined,
    );
    expect(foodDescribeRequestSchema.safeParse({ description: ' ab ' }).success).toBe(false);
    expect(foodDescribeRequestSchema.safeParse({}).success).toBe(false);
  });

  it('refuses anything that is not a small inline JPEG', () => {
    const tooLarge = MEAL_PHOTO_PREFIX + 'A'.repeat(COACH_PHOTO_LIMITS.characters);
    for (const refused of [
      'data:image/png;base64,AAAA',
      'data:Image/JPEG;base64,AAAA',
      'https://example.com/meal.jpg',
      'AAAA',
      // Not base64: the AI SDK would read such a payload as an address to download.
      `${MEAL_PHOTO_PREFIX}https://attacker.example/huge.jpg`,
      `${MEAL_PHOTO_PREFIX}http://169.254.169.254/latest/meta-data/`,
      MEAL_PHOTO_PREFIX,
      `${MEAL_PHOTO_PREFIX}AAAA\n`,
      tooLarge,
    ]) {
      expect(foodDescribeRequestSchema.safeParse({ photo: refused }).success).toBe(false);
      // A refused photo is not rescued by a description.
      expect(
        foodDescribeRequestSchema.safeParse({ photo: refused, description: 'pizza' }).success,
      ).toBe(false);
    }
    expect(
      foodDescribeRequestSchema.safeParse({
        photo: tooLarge.slice(0, COACH_PHOTO_LIMITS.characters),
      }).success,
    ).toBe(true);
  });
});

describe('portionFromPer100g', () => {
  it('scales macros to the portion weight', () => {
    expect(
      portionFromPer100g({
        name: 'Faux-filet',
        grams: 300,
        kcalPer100g: 200,
        proteinPer100g: 25,
        carbsPer100g: 0,
        fatPer100g: 10,
      }),
    ).toEqual({
      name: 'Faux-filet',
      grams: 300,
      kcal: 600,
      protein: 75,
      carbs: 0,
      fat: 30,
    });
  });
});

const lasagne = {
  name: 'Lasagnes',
  emoji: '🍝',
  searchName: 'lasagnes bolognaise',
  brand: null,
  grams: 350,
  kcalPer100g: 150,
  proteinPer100g: 8,
  carbsPer100g: 13,
  fatPer100g: 7,
};

describe('foodDescribeResultSchema', () => {
  // Gemini refuses a schema with nested limits, silently: the gateway falls back, 10 s later.
  it('sends the model no limit on any field', () => {
    const sent = JSON.stringify(z.toJSONSchema(foodDescribeResultSchema));
    expect(sent).not.toMatch(/"(min|max)(Items|Length|imum)"|"exclusiveM|"pattern"/);
  });

  it('accepts no dish at all: a photo without food', () => {
    expect(foodDescribeResultSchema.safeParse({ dishes: [], country: null }).success).toBe(true);
  });
});

describe('readDishes', () => {
  it('holds the answer to the limits the schema no longer states', () => {
    const [dish, ...others] = readDishes(
      Array.from({ length: 12 }, () => ({
        name: 'x'.repeat(200),
        items: Array.from({ length: 12 }, () => ({
          ...lasagne,
          name: 'y'.repeat(200),
          grams: 90_000,
          kcalPer100g: 5_000,
          proteinPer100g: -3,
        })),
      })),
    );
    expect(others).toHaveLength(7);
    expect(dish?.name).toHaveLength(80);
    expect(dish?.items).toHaveLength(8);
    expect(dish?.items[0]).toMatchObject({ grams: 5_000, kcalPer100g: 900, proteinPer100g: 0 });
    expect(dish?.items[0]?.name).toHaveLength(120);
  });

  it('drops a food without a name or a weight, and a dish left with none', () => {
    const dishes = readDishes([
      { name: 'Lasagnes', items: [lasagne, { ...lasagne, name: ' ' }] },
      { name: 'Rien', items: [{ ...lasagne, grams: 0 }] },
      { name: 'Vide', items: [] },
    ]);
    expect(dishes.map((dish) => dish.items.length)).toEqual([1]);
  });

  it('names an unnamed dish by its food, and searches a food by its name when none was given', () => {
    const [dish] = readDishes([{ name: ' ', items: [{ ...lasagne, searchName: ' ' }] }]);
    expect(dish?.name).toBe('Lasagnes');
    expect(dish?.items[0]?.searchName).toBe('Lasagnes');
  });
});

describe('foodEmoji', () => {
  it('keeps one emoji, joined and presented ones too', () => {
    for (const emoji of ['🥧', '☕️', '🍽️', '🍋‍🟩']) {
      expect(foodEmoji(` ${emoji} `), emoji).toBe(emoji);
    }
  });

  it('refuses words, two emojis and nothing', () => {
    for (const value of ['quiche', '🥧🥗', '7', '', null, undefined]) {
      expect(foodEmoji(value), String(value)).toBeNull();
    }
  });
});

describe('partialDishes', () => {
  it('tells a food once its weight is whole, never one still being written', () => {
    const writing = { name: 'Riz', emoji: '🍚', searchName: 'riz blanc cuit', grams: 3 };
    expect(partialDishes({ dishes: [{ name: 'Lasagnes', items: [lasagne, writing] }] })).toEqual({
      dishes: [{ name: 'Lasagnes', items: [{ name: 'Lasagnes', emoji: '🍝', grams: 350 }] }],
    });
    expect(partialDishes({ dishes: [{ name: 'Riz', items: [writing] }] })).toEqual({ dishes: [] });
    expect(partialDishes({})).toEqual({ dishes: [] });
  });
});

describe('coherentPer100g', () => {
  const figures = (kcal: number, protein: number, carbs: number, fat: number) => ({
    kcalPer100g: kcal,
    proteinPer100g: protein,
    carbsPer100g: carbs,
    fatPer100g: fat,
  });

  it('leaves figures that agree as they are', () => {
    expect(coherentPer100g(figures(150, 8, 13, 7))).toEqual(figures(150, 8, 13, 7));
  });

  it('raises an energy the macros alone exceed', () => {
    // 4 × 8 + 4 × 13 + 9 × 7 = 147 kcal: 60 cannot be.
    expect(coherentPer100g(figures(60, 8, 13, 7)).kcalPer100g).toBe(147);
  });

  it('keeps an energy above the macros: alcohol is none of the three', () => {
    expect(coherentPer100g(figures(82, 0.1, 2.6, 0)).kcalPer100g).toBe(82);
  });

  it('brings macros back to 100 g in 100 g', () => {
    const fixed = coherentPer100g(figures(500, 40, 60, 60));
    expect(fixed.proteinPer100g + fixed.carbsPer100g + fixed.fatPer100g).toBeCloseTo(100, 0);
    expect(fixed.fatPer100g).toBe(37.5);
  });
});

describe('countryCode', () => {
  it.each([
    ['fr', 'FR'],
    [' US ', 'US'],
    ['France', null],
    ['', null],
    [null, null],
    [undefined, null],
  ])('reads %j as %j', (value, expected) => {
    expect(countryCode(value)).toBe(expected);
  });
});
