import { NextRequest, NextResponse } from 'next/server';
import { isProAthlete } from '@sharpit/server/lib/access/is-pro-athlete';
import { PRO_REQUIRED } from '@sharpit/server/lib/access/require-pro';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import {
  FoodDescribeEmptyError,
  FoodDescribeUnavailableError,
} from '@sharpit/server/lib/nutrition/food-log/food-describe';
import {
  MEAL_PHOTO_CAP_COPY,
  releaseMealPhoto,
  reserveMealPhoto,
  type MealPhotoReservation,
  type MealPhotoTier,
} from '@sharpit/server/lib/nutrition/food-log/meal-photo-allowance';
import { describedMeal } from '@sharpit/server/lib/nutrition/food-log/described-meal';
import { describeCoachChatError } from '@sharpit/server/lib/coach/chat/coach-chat-outcome';
import {
  countryCode,
  foodDescribeRequestSchema,
  MIN_DESCRIPTION_CHARACTERS,
} from '@sharpit/server/lib/nutrition/food-log/food-describe-schema';
import { athleteHasAiProcessingConsent } from '@sharpit/server/lib/privacy/consent-store';
import {
  checkRateLimits,
  rateLimitJsonResponse,
  rateLimiters,
} from '@sharpit/server/lib/rate-limit';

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
