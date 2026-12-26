import { z } from 'zod';
import { COACH_PHOTO_LIMITS } from '@sharpit/server/lib/coach/chat/coach-chat-photos';

/**
 * What the model answers with. No bound on any field, and none may be added: Gemini compiles the
 * schema and refuses one with nested limits (« too many states for serving »), so every read
 * waited ten seconds for that refusal, then for a fallback model (ADR-236). The limits are
 * applied to the answer instead (`readDish`).
 */
export const foodDescribeItemSchema = z.object({
  name: z.string(),
  /** The food's picture, one emoji. */
  emoji: z.string(),
  /** The food as a French composition table writes it: what the catalogs are searched with. */
  searchName: z.string(),
  /** The restaurant or food chain the athlete names for this food; null when they name none. */
  brand: z.string().nullable(),
  grams: z.number(),
  kcalPer100g: z.number(),
  proteinPer100g: z.number(),
  carbsPer100g: z.number(),
  fatPer100g: z.number(),
});

/** One dish of the description — a starter, a main, a dessert — estimated on its own. */
export const foodDescribeDishSchema = z.object({
  name: z.string(),
  items: z.array(foodDescribeItemSchema),
});

export const foodDescribeResultSchema = z.object({
  /** Empty when a photo shows no food: the model must be able to say so (answered 422). */
  dishes: z.array(foodDescribeDishSchema),
  /** ISO 3166-1 alpha-2 country the athlete says they ate in; null when they name no place. */
  country: z.string().nullable(),
});

type AnsweredItem = z.infer<typeof foodDescribeItemSchema>;

export type FoodDescribeItem = Omit<AnsweredItem, 'emoji' | 'brand'> & {
  /** Null when the model gave no single emoji. */
  emoji?: string | null;
  brand?: string | null;
};
export type FoodDescribeDish = { name: string; items: FoodDescribeItem[] };
export type FoodDescribeResult = { dishes: FoodDescribeDish[]; country: string | null };

const MAX_DISHES = 8;
const MAX_ITEMS_PER_DISH = 8;
/** Logged as the group's label, hence its limit (ADR-134). */
const MAX_DISH_NAME = 80;
const MAX_FOOD_NAME = 120;

/** The answered dishes within their limits; a food without a name or a weight is no food. */
export function readDishes(dishes: z.infer<typeof foodDescribeDishSchema>[]): FoodDescribeDish[] {
  return dishes
    .map((dish) => {
      const items = dish.items
        .filter((item) => item.name.trim() !== '' && item.grams > 0)
        .slice(0, MAX_ITEMS_PER_DISH)
        .map(readItem);
      return { name: (dish.name.trim() || (items[0]?.name ?? '')).slice(0, MAX_DISH_NAME), items };
    })
    .filter((dish) => dish.items.length > 0)
    .slice(0, MAX_DISHES);
}

function readItem(item: AnsweredItem): FoodDescribeItem {
  const name = item.name.trim().slice(0, MAX_FOOD_NAME);
  return coherentPer100g({
    name,
    emoji: foodEmoji(item.emoji),
    searchName: item.searchName.trim().slice(0, MAX_FOOD_NAME) || name,
    brand: item.brand?.trim().slice(0, 60) || null,
    grams: Math.min(5_000, Math.max(1, Math.round(item.grams))),
    kcalPer100g: clamp(item.kcalPer100g, 0, 900),
    proteinPer100g: clamp(item.proteinPer100g, 0, 100),
    carbsPer100g: clamp(item.carbsPer100g, 0, 100),
    fatPer100g: clamp(item.fatPer100g, 0, 100),
  });
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(n * 10) / 10));
}

const ONE_EMOJI = new RegExp('^\\p{RGI_Emoji}$', 'v');

/** The answer when it is exactly one emoji, else null: the app then reads the food's name. */
export function foodEmoji(value: string | null | undefined): string | null {
  const emoji = value?.trim() ?? '';
  // « ☕️ » is « ☕ » and a presentation mark that only some emojis are listed with.
  return ONE_EMOJI.test(emoji) || ONE_EMOJI.test(emoji.replace('\uFE0F', '')) ? emoji : null;
}

/** A food being read: what is certain while the rest of the meal is still being written. */
export type FoodDescribePartial = {
  dishes: { name: string; items: { name: string; emoji: string | null; grams: number }[] }[];
};

type DeepPartialAnswer = {
  dishes?: ({ name?: string; items?: (Partial<AnsweredItem> | undefined)[] } | undefined)[];
};

/**
 * The foods already whole in an answer still being written. A weight counts once the field after
 * it has begun: « 3 » may be the start of « 300 ».
 */
export function partialDishes(answer: DeepPartialAnswer): FoodDescribePartial {
  const dishes = (answer.dishes ?? []).slice(0, MAX_DISHES).map((dish) => ({
    name: dish?.name ?? '',
    items: (dish?.items ?? []).slice(0, MAX_ITEMS_PER_DISH).flatMap((item) =>
      item?.name?.trim() && item.grams && item.kcalPer100g !== undefined
        ? [
            {
              name: item.name.trim(),
              emoji: foodEmoji(item.emoji),
              grams: Math.max(1, Math.round(item.grams)),
            },
          ]
        : [],
    ),
  }));
  return { dishes: dishes.filter((dish) => dish.items.length > 0) };
}

/** How a meal photo travels: the app encodes JPEG, inline, as the coach's photos are (ADR-215). */
export const MEAL_PHOTO_PREFIX = 'data:image/jpeg;base64,';

/**
 * The whole data URL: strict base64 after the prefix. Anything else (a URL, an empty payload) could
 * be read by the AI SDK as a remote address to download.
 */
const MEAL_PHOTO_PATTERN = new RegExp(`^${MEAL_PHOTO_PREFIX}[A-Za-z0-9+/]+={0,2}$`);

export const MIN_DESCRIPTION_CHARACTERS = 3;

export const foodDescribeRequestSchema = z
  .object({
    description: z.string().trim().max(2_000).optional(),
    photo: z.string().max(COACH_PHOTO_LIMITS.characters).regex(MEAL_PHOTO_PATTERN).optional(),
    /** The device's region: the country a chain's menu is read in (ADR-179). */
    country: z.string().trim().optional(),
    /** Read while the athlete writes, before they ask for it. */
    ahead: z.boolean().optional(),
  })
  // Words too short to name a food are no description: beside a photo they are dropped.
  .transform(({ description, ...rest }) => ({
    ...rest,
    description:
      description && description.length >= MIN_DESCRIPTION_CHARACTERS ? description : undefined,
  }))
  .refine((body) => body.description !== undefined || body.photo !== undefined);

/** A two-letter country code in upper case, or null for anything else. */
export function countryCode(value: string | null | undefined): string | null {
  const code = value?.trim().toUpperCase() ?? '';
  return /^[A-Z]{2}$/.test(code) ? code : null;
}

export type FoodDescribeRequest = z.infer<typeof foodDescribeRequestSchema>;

/** Portion macros for a quick-add entry (same contract as `FoodQuickAdd`). */
export function portionFromPer100g(item: {
  name: string;
  grams: number;
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
}): {
  name: string;
  grams: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
} {
  const factor = item.grams / 100;
  const round1 = (n: number) => Math.round(n * 10) / 10;
  return {
    name: item.name,
    grams: Math.round(item.grams),
    kcal: Math.round(item.kcalPer100g * factor),
    protein: round1(item.proteinPer100g * factor),
    carbs: round1(item.carbsPer100g * factor),
    fat: round1(item.fatPer100g * factor),
  };
}

type Per100g = Pick<
  FoodDescribeItem,
  'kcalPer100g' | 'proteinPer100g' | 'carbsPer100g' | 'fatPer100g'
>;

/** Energy below what the macros alone bring is impossible; this far under, it is a model slip. */
const ATWATER_TOLERANCE = 0.85;

/**
 * Figures a food can physically have: at most 100 g of macros in 100 g, and never less energy
 * than those macros bring (4/4/9 kcal per gram). More energy than the macros is left alone:
 * alcohol (7 kcal/g) is not one of the three.
 */
export function coherentPer100g<T extends Per100g>(item: T): T {
  const round1 = (n: number) => Math.round(n * 10) / 10;
  const total = item.proteinPer100g + item.carbsPer100g + item.fatPer100g;
  const scale = total > 100 ? 100 / total : 1;
  const protein = round1(item.proteinPer100g * scale);
  const carbs = round1(item.carbsPer100g * scale);
  const fat = round1(item.fatPer100g * scale);
  const fromMacros = 4 * protein + 4 * carbs + 9 * fat;
  const kcal =
    item.kcalPer100g < fromMacros * ATWATER_TOLERANCE ? Math.round(fromMacros) : item.kcalPer100g;
  return {
    ...item,
    kcalPer100g: kcal,
    proteinPer100g: protein,
    carbsPer100g: carbs,
    fatPer100g: fat,
  };
}
