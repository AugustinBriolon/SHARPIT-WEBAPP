import { NextRequest, NextResponse } from 'next/server';
import { isProAthlete } from '@sharpit/server/lib/access/is-pro-athlete';
import { PRO_REQUIRED } from '@sharpit/server/lib/access/require-pro';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import { loadDeclaredDiet } from '@sharpit/server/lib/nutrition/analysis/nutrition-analysis-inputs';
import {
  describeMealFromText,
  FoodDescribeEmptyError,
  FoodDescribeUnavailableError,
} from '@sharpit/server/lib/nutrition/food-log/food-describe';
import {
  ciqualAlternatives,
  describedConfidence,
  describedSource,
} from '@sharpit/server/lib/nutrition/food-log/food-describe-confidence';
import {
  resolveDescribedFoods,
  type DescribeMatchSource,
} from '@sharpit/server/lib/nutrition/food-log/food-describe-resolve';
import {
  MEAL_PHOTO_CAP_COPY,
  releaseMealPhoto,
  reserveMealPhoto,
  type MealPhotoReservation,
  type MealPhotoTier,
} from '@sharpit/server/lib/nutrition/food-log/meal-photo-allowance';
import { mealReading } from '@sharpit/server/lib/nutrition/food-log/meal-reading';
import { loadMealReadingContext } from '@sharpit/server/lib/nutrition/food-log/meal-reading-inputs';
import {
  MENU_SEARCHES_PER_DESCRIBE,
  menuSearchAllowance,
} from '@sharpit/server/lib/nutrition/food-log/menu-item';
import { describeCoachChatError } from '@sharpit/server/lib/coach/chat/coach-chat-outcome';
import {
  countryCode,
  foodDescribeRequestSchema,
  MIN_DESCRIPTION_CHARACTERS,
  portionFromPer100g,
  type FoodDescribeItem,
} from '@sharpit/server/lib/nutrition/food-log/food-describe-schema';
import { servedProduct } from '@sharpit/server/lib/nutrition/food-log/food-log-service';
import { athleteHasAiProcessingConsent } from '@sharpit/server/lib/privacy/consent-store';
import {
  checkRateLimits,
  rateLimitJsonResponse,
  rateLimiters,
} from '@sharpit/server/lib/rate-limit';
import type { FoodProduct } from '@prisma/client';

/** The refusal of a spent photo allowance; the app keys its teaser or « Décrire en mots » on it. */
export const PHOTO_CAP = 'photo_cap';

/**
 * `POST /api/v1/food-log/describe` — a meal in words, in a photo, or both → its dishes, each
 * one's foods matched to known products when the name is confident (eaten → own → Ciqual → OFF),
 * else estimated. The photo is read for this request and never stored (ADR-215). Words are Pro;
 * a photo on its own is also read for a Free athlete, three a week (ADR-216), and a Pro photo
 * comes back with the coach's reading and each food's confidence.
 */
export async function POST(request: NextRequest) {
  let athleteId: string;
  try {
    athleteId = await getCurrentAthleteId();
  } catch {
    return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
  }

  // Independent reads, started together; refusals are still answered in the same order.
  const [limited, isPro, hasConsent, body] = await Promise.all([
    checkRateLimits([rateLimiters.foodDescribeBurst, rateLimiters.foodDescribe], athleteId, {
      failClosed: true,
    }),
    isProAthlete(athleteId),
    athleteHasAiProcessingConsent(athleteId),
    request.json().catch(() => null),
  ]);
  if (!limited.ok) {
    const { body: error, status } = rateLimitJsonResponse(limited);
    return NextResponse.json(error, { status });
  }

  const parsed = foodDescribeRequestSchema.safeParse(body);
  const refused = requestRefusal(isPro || isPhotoAlone(body), hasConsent, parsed.success);
  if (refused || !parsed.success) {
    return refused ?? invalidBody();
  }
  const { description, photo } = parsed.data;

  const tier = isPro ? 'pro' : 'free';

  // Reserved before the model call so requests sent together cannot share the last photo, and
  // given back below: a photo that fails, shows no meal or is refused costs the athlete nothing.
  const reservation = photo ? await reserveMealPhoto(athleteId, tier) : undefined;
  const refusal = photoRefusal(reservation, tier);
  if (refusal) {
    return refusal;
  }

  try {
    const answer = await describedMeal({
      athleteId,
      description,
      photo,
      country: countryCode(parsed.data.country),
      // What only a Pro photo read carries: the coach's reading, confidence and alternatives.
      isProPhoto: isPro && photo !== undefined,
      abortSignal: request.signal,
    });
    // Absent without a photo: JSON drops an undefined field.
    return NextResponse.json({ ...answer, photoQuota: reservation?.quota });
  } catch (error) {
    await releaseMealPhoto(athleteId, reservation);
    return describeFailure(error);
  }
}

const invalidBody = () =>
  NextResponse.json(
    { error: 'Décris ton repas en quelques mots (plats et quantités).' },
    { status: 400 },
  );

/**
 * A photo with no words: what a Free athlete may send (ADR-216). Read from the body as sent,
 * not as parsed, so a photo the schema refuses (too large) answers 400 and not the Pro refusal.
 */
function isPhotoAlone(body: unknown): boolean {
  const { photo, description } = (body ?? {}) as { photo?: unknown; description?: unknown };
  const hasWords =
    typeof description === 'string' && description.trim().length >= MIN_DESCRIPTION_CHARACTERS;
  return photo !== undefined && photo !== null && !hasWords;
}

/** Who may ask, answered in order: Pro for words, the AI consent for everyone, a readable body. */
function requestRefusal(
  mayAsk: boolean,
  hasConsent: boolean,
  isReadable: boolean,
): NextResponse | null {
  if (!mayAsk) {
    return NextResponse.json(
      { error: 'Décrire un repas est réservé à SharpIt Pro.', code: PRO_REQUIRED },
      { status: 403 },
    );
  }
  if (!hasConsent) {
    return NextResponse.json(
      { error: 'Active le traitement IA dans Confidentialité pour décrire un repas.' },
      { status: 403 },
    );
  }
  return isReadable ? null : invalidBody();
}

/**
 * Why a photo cannot be read now: the allowance is unreadable (null → 503) or spent (429).
 * Null when one was reserved, and without a photo (`undefined`).
 */
function photoRefusal(
  reservation: MealPhotoReservation | null | undefined,
  tier: MealPhotoTier,
): NextResponse | null {
  if (reservation === null) {
    const { body: error, status } = rateLimitJsonResponse({
      ok: false,
      cause: 'unavailable',
      retryAfterSeconds: 60,
    });
    return NextResponse.json(error, { status });
  }
  if (reservation === undefined || reservation.reserved) {
    return null;
  }
  return NextResponse.json(
    { error: MEAL_PHOTO_CAP_COPY[tier], code: PHOTO_CAP, photoQuota: reservation.quota },
    { status: 429 },
  );
}

function describeFailure(error: unknown): NextResponse {
  if (error instanceof FoodDescribeEmptyError) {
    return NextResponse.json({ error: error.message }, { status: 422 });
  }
  if (error instanceof FoodDescribeUnavailableError) {
    return NextResponse.json({ error: error.message }, { status: 503 });
  }
  // Name and message only: a gateway error carries the request body, the photo with it.
  console.error('[api/v1/food-log/describe]', describeCoachChatError(error));
  return NextResponse.json(
    { error: 'Impossible de décrire ce repas. Réessaie dans un instant.' },
    { status: 500 },
  );
}

/** The meal read by the model, its foods resolved and served; throws what `describeFailure` words. */
async function describedMeal(input: {
  athleteId: string;
  description: string | undefined;
  photo: string | undefined;
  /** The device's region, already read as a country code. */
  country: string | null;
  isProPhoto: boolean;
  abortSignal: AbortSignal;
}) {
  const { athleteId, description, photo, isProPhoto } = input;
  // A chain is only searched when the athlete's words name it: a photo alone pays for none.
  const takeMenuSearch = menuSearchAllowance(description ? MENU_SEARCHES_PER_DESCRIBE : 0);
  const result = await describeMealFromText({
    athleteId,
    description,
    photo,
    abortSignal: input.abortSignal,
  });
  // Where the athlete says they ate, else where their phone is set, else France.
  const country = result.country ?? input.country ?? 'FR';
  const [dishes, diets, readingContext] = await Promise.all([
    Promise.all(
      result.dishes.map(async (dish) => ({
        name: dish.name,
        resolved: await resolveDescribedFoods(athleteId, dish.items, country, takeMenuSearch),
      })),
    ),
    loadDeclaredDiet(athleteId),
    // Beside the food resolution, so the reading adds no wait; a failed load only drops it.
    isProPhoto ? loadMealReadingContext(athleteId).catch(() => null) : null,
  ]);
  const served = dishes.map((dish) => ({
    name: dish.name,
    items: dish.resolved.map(({ item, product, match }) => ({
      ...serializeDescribedItem(item, product, match, diets),
      ...(isProPhoto ? describedTrust(item, product, match) : {}),
    })),
  }));
  // `items` is the same foods flat: what the app builds before the dishes read.
  const items = served.flatMap((dish) => dish.items);
  const sentences = readingContext ? mealReading({ ...readingContext, meal: totals(items) }) : [];
  return { dishes: served, items, ...(sentences.length > 0 ? { reading: { sentences } } : {}) };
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
  if (!product) {
    return {
      ...estimated,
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
