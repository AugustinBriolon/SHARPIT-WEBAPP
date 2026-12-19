import { NextRequest, NextResponse } from 'next/server';
import { isProAthlete } from '@sharpit/server/lib/access/is-pro-athlete';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import { loadDeclaredDiet } from '@sharpit/server/lib/nutrition/analysis/nutrition-analysis-inputs';
import {
  describeMealFromText,
  FoodDescribeEmptyError,
  FoodDescribeUnavailableError,
} from '@sharpit/server/lib/nutrition/food-log/food-describe';
import { resolveDescribedFoods } from '@sharpit/server/lib/nutrition/food-log/food-describe-resolve';
import {
  MENU_SEARCHES_PER_DESCRIBE,
  menuSearchAllowance,
} from '@sharpit/server/lib/nutrition/food-log/menu-item';
import { describeCoachChatError } from '@sharpit/server/lib/coach/chat/coach-chat-outcome';
import {
  countryCode,
  foodDescribeRequestSchema,
  portionFromPer100g,
  type FoodDescribeItem,
} from '@sharpit/server/lib/nutrition/food-log/food-describe-schema';
import { servedProduct } from '@sharpit/server/lib/nutrition/food-log/food-log-service';
import { athleteHasAiProcessingConsent } from '@sharpit/server/lib/privacy/consent-store';
import {
  checkRateLimit,
  checkRateLimits,
  rateLimitJsonResponse,
  rateLimiters,
} from '@sharpit/server/lib/rate-limit';
import type { FoodProduct } from '@prisma/client';

/** What the athlete reads once the day's meal photos are spent: words still work. */
export const FOOD_PHOTO_CAP_COPY =
  "Tu as atteint la limite de photos pour aujourd'hui. Décris ton repas en quelques mots.";

/**
 * `POST /api/v1/food-log/describe` — Pro: a meal in words, in a photo, or both → its dishes, each
 * one's foods matched to known products when the name is confident (eaten → own → Ciqual → OFF),
 * else estimated. The photo is read for this request and never stored (ADR-215).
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

  if (!isPro) {
    return NextResponse.json(
      { error: 'Décrire un repas est réservé à SharpIt Pro.' },
      { status: 403 },
    );
  }

  if (!hasConsent) {
    return NextResponse.json(
      { error: 'Active le traitement IA dans Confidentialité pour décrire un repas.' },
      { status: 403 },
    );
  }

  const parsed = foodDescribeRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Décris ton repas en quelques mots (plats et quantités).' },
      { status: 400 },
    );
  }
  const { description, photo } = parsed.data;

  // Read last, and only for a photo: a request refused above never spends one.
  if (photo) {
    const photoLimit = await checkRateLimit(rateLimiters.foodPhoto, athleteId, {
      failClosed: true,
    });
    if (!photoLimit.ok) {
      const { body: error, status } = rateLimitJsonResponse(photoLimit, FOOD_PHOTO_CAP_COPY);
      return NextResponse.json(error, { status });
    }
  }

  // A chain is only searched when the athlete's words name it: a photo alone pays for none.
  const takeMenuSearch = menuSearchAllowance(description ? MENU_SEARCHES_PER_DESCRIBE : 0);

  try {
    const result = await describeMealFromText({
      athleteId,
      description,
      photo,
      abortSignal: request.signal,
    });
    // Where the athlete says they ate, else where their phone is set, else France.
    const country = result.country ?? countryCode(parsed.data.country) ?? 'FR';
    const [dishes, diets] = await Promise.all([
      Promise.all(
        result.dishes.map(async (dish) => ({
          name: dish.name,
          resolved: await resolveDescribedFoods(athleteId, dish.items, country, takeMenuSearch),
        })),
      ),
      loadDeclaredDiet(athleteId),
    ]);
    const served = dishes.map((dish) => ({
      name: dish.name,
      items: dish.resolved.map(({ item, product, match }) =>
        serializeDescribedItem(item, product, match, diets),
      ),
    }));
    // `items` is the same foods flat: what the app builds before the dishes read.
    return NextResponse.json({ dishes: served, items: served.flatMap((dish) => dish.items) });
  } catch (error) {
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
}

function serializeDescribedItem(
  item: FoodDescribeItem,
  product: FoodProduct | null,
  match: string | null,
  diets: Parameters<typeof servedProduct>[1],
) {
  const estimated = portionFromPer100g(item);
  if (!product) {
    return {
      ...estimated,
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
  };
}
