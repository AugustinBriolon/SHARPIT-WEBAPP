import type { FoodProduct } from '@prisma/client';
import {
  FOOD_MATCH_TIER_GENERIC,
  FOOD_MATCH_TIER_OFF,
  FOOD_MATCH_TIER_PERSONAL,
  foodMatchTier,
  rankFoodsByName,
} from '@sharpit/app/lib/nutrition/food-log/food-search-ranking';
import { searchCiqualFoods } from './ciqual-search';
import type { FoodDescribeItem } from './food-describe-schema';
import {
  cacheGenericFoods,
  cacheSearchResults,
  searchEatenFoods,
  searchOwnFoods,
} from './food-log-service';
import { findMenuItem, wholeServingsGrams } from './menu-item';
import { searchOffProducts } from './open-food-facts-client';

/** Where a described line was linked, when a product matched. */
export type DescribeMatchSource = 'eaten' | 'own' | 'generic' | 'product' | 'menu';

export type ResolvedDescribedFood = {
  item: FoodDescribeItem;
  product: FoodProduct | null;
  match: DescribeMatchSource | null;
};

/**
 * Link each LLM food line to a known product when its table name is a confident match:
 * already eaten → own foods → Ciqual → Open Food Facts. No inventing of custom foods.
 * A food of a named chain is first read on that chain's menu in `country` (ADR-179);
 * `takeMenuSearch` is the request's allowance of web searches for menus not stored yet.
 */
export async function resolveDescribedFoods(
  athleteId: string,
  items: FoodDescribeItem[],
  country: string,
  takeMenuSearch: () => boolean,
): Promise<ResolvedDescribedFood[]> {
  return Promise.all(
    items.map(async (item) => {
      const menuItem = item.brand
        ? await findMenuItem({
            athleteId,
            brand: item.brand,
            name: item.name,
            country,
            fallbackGrams: item.grams,
            takeSearch: takeMenuSearch,
          })
        : null;
      if (menuItem) {
        const grams = wholeServingsGrams(item.grams, menuItem.servingGrams);
        return { item: { ...item, grams }, product: menuItem, match: 'menu' as const };
      }
      const linked = await resolveDescribedName(athleteId, item.searchName, (product) =>
        isPlausibleMatch(item.kcalPer100g, product.kcalPer100g),
      );
      return { item, product: linked?.product ?? null, match: linked?.match ?? null };
    }),
  );
}

/**
 * Open Food Facts is asked last, for a food no other catalog knows, and may stall for its whole
 * twelve seconds, twice: past this the model's estimate is kept.
 */
const OFF_BUDGET_MS = 2_000;

/** Energies this close are the same food told twice; under the gap, a ratio means nothing. */
const PLAUSIBLE_KCAL_RATIO = 1.6;
const PLAUSIBLE_KCAL_GAP = 25;

/**
 * Whether a catalog food can be the one the model estimated. Words alone link « riz » to raw
 * rice (352 kcal against 145 cooked) and « mayonnaise » to a sandwich: two sources that disagree
 * this much on energy are not naming the same food, and the estimate is kept instead.
 */
export function isPlausibleMatch(estimatedKcal: number, productKcal: number): boolean {
  const [low, high] = [estimatedKcal, productKcal].sort((a, b) => a - b) as [number, number];
  return high - low <= PLAUSIBLE_KCAL_GAP || high <= low * PLAUSIBLE_KCAL_RATIO;
}

export async function resolveDescribedName(
  athleteId: string,
  name: string,
  accepts: (product: FoodProduct) => boolean = () => true,
): Promise<{ product: FoodProduct; match: DescribeMatchSource } | null> {
  const query = name.trim();
  if (query.length < 2) {
    return null;
  }

  const [eaten, own] = await Promise.all([
    searchEatenFoods(athleteId, query),
    searchOwnFoods(athleteId, query),
  ]);
  const pickReliable = (products: FoodProduct[], minTier: number) =>
    pickConfident(products.filter(accepts), query, minTier);
  const eatenHit = pickReliable(
    eaten.map((row) => row.product),
    FOOD_MATCH_TIER_PERSONAL,
  );
  if (eatenHit) {
    return { product: eatenHit, match: 'eaten' };
  }
  const ownHit = pickReliable(own, FOOD_MATCH_TIER_PERSONAL);
  if (ownHit) {
    return { product: ownHit, match: 'own' };
  }

  const generic = await cacheGenericFoods(searchCiqualFoods(query, 5));
  const genericHit = pickReliable(generic, FOOD_MATCH_TIER_GENERIC);
  if (genericHit) {
    return { product: genericHit, match: 'generic' };
  }

  try {
    const budget = AbortSignal.timeout(OFF_BUDGET_MS);
    const fetcher: typeof fetch = (url, init) => fetch(url, { ...init, signal: budget });
    const off = await cacheSearchResults(await searchOffProducts(query, { limit: 5, fetcher }));
    const offHit = pickReliable(off, FOOD_MATCH_TIER_OFF);
    if (offHit) {
      return { product: offHit, match: 'product' };
    }
  } catch (error) {
    console.error('[food-describe] off search', error);
  }

  return null;
}

function pickConfident(
  products: FoodProduct[],
  query: string,
  minTier: number,
): FoodProduct | null {
  if (products.length === 0) {
    return null;
  }
  const [best] = rankFoodsByName(query, products);
  if (!best || foodMatchTier(best, query) < minTier) {
    return null;
  }
  return best;
}
