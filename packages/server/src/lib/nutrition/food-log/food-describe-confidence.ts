import { searchCiqualFoods } from './ciqual-search';
import { isPlausibleMatch, type DescribeMatchSource } from './food-describe-resolve';

/**
 * Where a described food's figures come from, and how sure the link is (ADR-216). Everything
 * here is derived from what the resolver already found: no model call, no network call.
 */

/** The source the athlete is shown beside each figure. */
export type DescribedSource = 'ciqual' | 'product' | 'own' | 'eaten' | 'menu' | 'estimate';

export type DescribedConfidence = 'high' | 'medium' | 'low';

export type DescribedAlternative = {
  name: string;
  per100g: { kcal: number; protein: number; carbs: number; fat: number };
  source: 'ciqual';
};

const SOURCE_OF: Record<DescribeMatchSource, DescribedSource> = {
  eaten: 'eaten',
  own: 'own',
  generic: 'ciqual',
  product: 'product',
  menu: 'menu',
};

export function describedSource(match: DescribeMatchSource | null): DescribedSource {
  return match ? SOURCE_OF[match] : 'estimate';
}

/**
 * Two readings of the same food as eaten (roasted or grilled, white or wholegrain) sit within a
 * quarter of each other, or within 25 kcal for light foods where a ratio means nothing. The
 * plausibility gate (`isPlausibleMatch`) lets a match through up to 1.6 times: between the two,
 * the name matched but the energy only passed on the gate's tolerance.
 */
const CLOSE_KCAL_RATIO = 1.25;
const CLOSE_KCAL_GAP = 25;

function isCloseEnergy(estimatedKcal: number, productKcal: number): boolean {
  const [low, high] = [estimatedKcal, productKcal].sort((a, b) => a - b) as [number, number];
  return high - low <= CLOSE_KCAL_GAP || high <= low * CLOSE_KCAL_RATIO;
}

/**
 * How sure the food and its figures per 100 g are — not the portion, which the athlete checks.
 * - `high`: a chain's own figure for its item, or a table / personal food whose energy agrees
 *   with what the model saw.
 * - `medium`: a match kept on the gate's tolerance, or any Open Food Facts hit (crowd-sourced,
 *   and one product among many of that name).
 * - `low`: no catalogue match, the model's own estimate.
 */
export function describedConfidence(
  match: DescribeMatchSource | null,
  estimatedKcal: number,
  productKcal: number | null,
): DescribedConfidence {
  if (match === null || productKcal === null) {
    return 'low';
  }
  if (match === 'menu') {
    return 'high';
  }
  if (match === 'product') {
    return 'medium';
  }
  return isCloseEnergy(estimatedKcal, productKcal) ? 'high' : 'medium';
}

const MAX_ALTERNATIVES = 2;
/** As many as the resolver searches: the gate below refuses most name-only hits. */
const SEARCHED = 5;

/**
 * What else the food could be when the read is unsure: the other Ciqual foods the same search
 * finds, from the table in memory, behind the resolver's energy gate — « riz » also finds raw
 * rice, which is not what is on the plate. Never Open Food Facts: an alternative costs no request.
 */
export function ciqualAlternatives(
  searchName: string,
  chosenName: string,
  estimatedKcal: number,
): DescribedAlternative[] {
  return searchCiqualFoods(searchName, SEARCHED)
    .filter((food) => food.name !== chosenName && isPlausibleMatch(estimatedKcal, food.kcalPer100g))
    .slice(0, MAX_ALTERNATIVES)
    .map((food) => ({
      name: food.name,
      per100g: {
        kcal: food.kcalPer100g,
        protein: food.proteinPer100g,
        carbs: food.carbsPer100g,
        fat: food.fatPer100g,
      },
      source: 'ciqual',
    }));
}
