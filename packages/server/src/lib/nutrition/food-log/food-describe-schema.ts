import { z } from 'zod';
import { COACH_PHOTO_LIMITS } from '@sharpit/server/lib/coach/chat/coach-chat-photos';

/** One food line the model extracts from a free-text meal description. Values are per 100 g. */
export const foodDescribeItemSchema = z.object({
  name: z.string().trim().min(1).max(120),
  /** The food as a French composition table writes it: what the catalogs are searched with. */
  searchName: z.string().trim().min(1).max(120),
  /** The restaurant or food chain the athlete names for this food; null when they name none. */
  brand: z.string().trim().max(60).nullish(),
  grams: z.number().finite().min(1).max(5_000),
  kcalPer100g: z.number().finite().min(0).max(900),
  proteinPer100g: z.number().finite().min(0).max(100),
  carbsPer100g: z.number().finite().min(0).max(100),
  fatPer100g: z.number().finite().min(0).max(100),
});

/** One dish of the description — a starter, a main, a dessert — estimated on its own. */
export const foodDescribeDishSchema = z.object({
  /** Logged as the group's label, hence its limit (ADR-134). */
  name: z.string().trim().min(1).max(80),
  items: z.array(foodDescribeItemSchema).min(1).max(8),
});

export const foodDescribeResultSchema = z.object({
  /** Empty when a photo shows no food: the model must be able to say so (answered 422). */
  dishes: z.array(foodDescribeDishSchema).max(8),
  /** ISO 3166-1 alpha-2 country the athlete says they ate in; null when they name no place. */
  country: z.string().trim().nullish(),
});

export type FoodDescribeItem = z.infer<typeof foodDescribeItemSchema>;
export type FoodDescribeDish = z.infer<typeof foodDescribeDishSchema>;
export type FoodDescribeResult = z.infer<typeof foodDescribeResultSchema>;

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
