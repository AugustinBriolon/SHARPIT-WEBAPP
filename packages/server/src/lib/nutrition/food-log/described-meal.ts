import type { FoodProduct } from '@prisma/client';
import { loadDeclaredDiet } from '@sharpit/server/lib/nutrition/analysis/nutrition-analysis-inputs';
import { describeMealFromText } from './food-describe';
import {
  ciqualAlternatives,
  describedConfidence,
  describedSource,
} from './food-describe-confidence';
import { resolveDescribedFoods, type DescribeMatchSource } from './food-describe-resolve';
import {
  portionFromPer100g,
  type FoodDescribeItem,
  type FoodDescribePartial,
} from './food-describe-schema';
import { servedProduct } from './food-log-service';
import { mealReading } from './meal-reading';
import { loadMealReadingContext } from './meal-reading-inputs';
import { MENU_SEARCHES_PER_DESCRIBE, menuSearchAllowance } from './menu-item';

/** A described meal as the app reads it: `POST /api/v1/food-log/describe` and the coach's meal card. */
export type DescribedMeal = Awaited<ReturnType<typeof describedMeal>>;

/** What a reader who follows the read is told before its end. */
export type DescribedMealProgress = {
  onPartial: (partial: FoodDescribePartial) => void;
  /**
   * The whole meal, before the chains' menus are searched on the web (up to 20 s): told only
   * when one is to be searched. Its chain foods are estimates the final meal may correct.
   */
  onEstimate: (meal: ServedMeal) => void;
};

type ServedMeal = {
  dishes: { name: string; items: ReturnType<typeof serializeDescribedItem>[] }[];
  items: ReturnType<typeof serializeDescribedItem>[];
};

/** The meal read by the model, its foods resolved and served; throws what `describeFailure` words. */
export async function describedMeal(input: {
  athleteId: string;
  description: string | undefined;
  photo: string | undefined;
  /** The device's region, already read as a country code. */
  country: string | null;
  isProPhoto: boolean;
  abortSignal: AbortSignal;
  progress?: DescribedMealProgress;
}) {
  const { athleteId, description, photo, isProPhoto } = input;
  // A chain is only searched when the athlete's words name it: a photo alone pays for none.
  const allowance = menuSearchAllowance(description ? MENU_SEARCHES_PER_DESCRIBE : 0);
  // Nor for a reader who left, as one who goes on writing does to the read begun ahead of them.
  const takeMenuSearch = () => !input.abortSignal.aborted && allowance();
  const result = await describeMealFromText({
    athleteId,
    description,
    photo,
    abortSignal: input.abortSignal,
    onPartial: input.progress?.onPartial,
  });
  // Where the athlete says they ate, else where their phone is set, else France.
  const country = result.country ?? input.country ?? 'FR';
  const resolve = (takeSearch: () => boolean) =>
    Promise.all(
      result.dishes.map(async (dish) => ({
        name: dish.name,
        resolved: await resolveDescribedFoods(athleteId, dish.items, country, takeSearch),
      })),
    );
  const dietsRead = loadDeclaredDiet(athleteId);
  const serve = (
    dishes: Awaited<ReturnType<typeof resolve>>,
    diets: Awaited<typeof dietsRead>,
  ): ServedMeal => {
    const served = dishes.map((dish) => ({
      name: dish.name,
      items: dish.resolved.map(({ item, product, match }) => ({
        ...serializeDescribedItem(item, product, match, diets),
        ...(isProPhoto ? describedTrust(item, product, match) : {}),
      })),
    }));
    // `items` is the same foods flat: what the app builds before the dishes read.
    return { dishes: served, items: served.flatMap((dish) => dish.items) };
  };
  /** Told what is known without the web first, then searched only if a menu is missing. */
  const resolveTellingEstimate = async ({ onEstimate }: DescribedMealProgress) => {
    let isMenuMissing = false;
    const known = await resolve(() => {
      isMenuMissing = true;
      return false;
    });
    if (!isMenuMissing || !description) {
      return known;
    }
    onEstimate(serve(known, await dietsRead));
    return resolve(takeMenuSearch);
  };
  const [dishes, diets, readingContext] = await Promise.all([
    input.progress ? resolveTellingEstimate(input.progress) : resolve(takeMenuSearch),
    dietsRead,
    // Beside the food resolution, so the reading adds no wait; a failed load only drops it.
    isProPhoto ? loadMealReadingContext(athleteId).catch(() => null) : null,
  ]);
  const served = serve(dishes, diets);
  const sentences = readingContext
    ? mealReading({ ...readingContext, meal: totals(served.items) })
    : [];
  return { ...served, ...(sentences.length > 0 ? { reading: { sentences } } : {}) };
}

function totals(items: { kcal: number; protein: number; carbs: number }[]) {
  const sum = (key: 'kcal' | 'protein' | 'carbs') =>
    items.reduce((total, item) => total + item[key], 0);
  return { kcal: sum('kcal'), protein: sum('protein'), carbs: sum('carbs') };
}

/** How sure a food is, and what else it could be when it is not sure (ADR-216, Pro photo). */
function describedTrust(
  item: FoodDescribeItem,
  product: FoodProduct | null,
  match: DescribeMatchSource | null,
) {
  const confidence = describedConfidence(match, item.kcalPer100g, product?.kcalPer100g ?? null);
  if (confidence === 'high') {
    return { confidence };
  }
  const alternatives = ciqualAlternatives(
    item.searchName,
    product?.name ?? item.name,
    item.kcalPer100g,
  );
  return alternatives.length > 0 ? { confidence, alternatives } : { confidence };
}

function serializeDescribedItem(
  item: FoodDescribeItem,
  product: FoodProduct | null,
  match: DescribeMatchSource | null,
  diets: Parameters<typeof servedProduct>[1],
) {
  const estimated = portionFromPer100g(item);
  const source = describedSource(product ? match : null);
  // Absent when the model gave none: the app then reads the food's name.
  const picture = item.emoji ? { emoji: item.emoji } : {};
  if (!product) {
    return {
      ...estimated,
      ...picture,
      source,
      per100g: {
        kcal: item.kcalPer100g,
        protein: item.proteinPer100g,
        carbs: item.carbsPer100g,
        fat: item.fatPer100g,
      },
      product: null,
      match: null,
    };
  }
  const factor = item.grams / 100;
  const round1 = (n: number) => Math.round(n * 10) / 10;
  return {
    name: product.name,
    ...picture,
    grams: estimated.grams,
    kcal: Math.round(product.kcalPer100g * factor),
    protein: round1(product.proteinPer100g * factor),
    carbs: round1(product.carbsPer100g * factor),
    fat: round1(product.fatPer100g * factor),
    per100g: {
      kcal: product.kcalPer100g,
      protein: product.proteinPer100g,
      carbs: product.carbsPer100g,
      fat: product.fatPer100g,
    },
    product: servedProduct(product, diets),
    match,
    source,
  };
}
