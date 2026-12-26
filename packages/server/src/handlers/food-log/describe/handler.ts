import { NextRequest, NextResponse } from 'next/server';
import {
  COACH_PROGRESS_HEADERS,
  encodeCoachProgressEvent,
  type CoachProgressEvent,
} from '@sharpit/app/lib/coach/chat/transcript/coach-progress-stream';
import { currentLocale } from '@sharpit/server/lib/locale/locale-context';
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
import {
  describedMeal,
  type DescribedMealProgress,
} from '@sharpit/server/lib/nutrition/food-log/described-meal';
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
 *
 * Asked for `text/event-stream`, it tells the foods as they are read (`partial`), then the meal
 * (`result`); a second `result` follows when a chain's menu had to be searched (ADR-236).
 */
export async function POST(request: NextRequest) {
  let athleteId: string;
  try {
    athleteId = await getCurrentAthleteId();
  } catch {
    return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
  }

  const body: unknown = await request.json().catch(() => null);
  const isAhead = (body as { ahead?: unknown } | null)?.ahead === true;
  // Independent reads, started together; refusals are still answered in the same order.
  const [limited, isPro, hasConsent] = await Promise.all([
    checkRateLimits(
      isAhead
        ? [rateLimiters.foodDescribeAheadBurst, rateLimiters.foodDescribeAhead]
        : [rateLimiters.foodDescribeBurst, rateLimiters.foodDescribe],
      athleteId,
      { failClosed: true },
    ),
    isProAthlete(athleteId),
    athleteHasAiProcessingConsent(athleteId),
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

  const read = async (progress?: DescribedMealProgress) => {
    try {
      const answer = await describedMeal({
        athleteId,
        description,
        photo,
        country: countryCode(parsed.data.country),
        // What only a Pro photo read carries: the coach's reading, confidence and alternatives.
        isProPhoto: isPro && photo !== undefined,
        abortSignal: request.signal,
        progress,
      });
      // Absent without a photo: JSON drops an undefined field.
      return { ...answer, photoQuota: reservation?.quota };
    } catch (error) {
      await releaseMealPhoto(athleteId, reservation);
      throw error;
    }
  };

  if (request.headers.get('accept')?.includes('text/event-stream')) {
    return followedRead(read);
  }
  try {
    return NextResponse.json(await read());
  } catch (error) {
    const { message, status } = describeFailure(error);
    return NextResponse.json({ error: message }, { status });
  }
}

/** The read told as it goes. A failure is the stream's last event, with the status it stands for. */
async function followedRead(
  read: (progress: DescribedMealProgress) => Promise<unknown>,
): Promise<Response> {
  // `inAppLocale` words JSON answers only: a stream words its own events.
  const worded =
    currentLocale() === 'en'
      ? (await import('@sharpit/server/lib/locale/translate-copy')).englishDeep
      : <T>(value: T) => value;
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: CoachProgressEvent<unknown, unknown>) => {
        try {
          controller.enqueue(encoder.encode(encodeCoachProgressEvent(worded(event))));
        } catch {
          // The athlete left: the request's signal stops the read, nothing is left to tell.
        }
      };
      try {
        const value = await read({
          onPartial: (partial) => send({ type: 'partial', value: partial }),
          onEstimate: (meal) => send({ type: 'result', value: meal }),
        });
        send({ type: 'result', value });
      } catch (error) {
        send({ type: 'error', ...describeFailure(error) });
      }
      try {
        controller.close();
      } catch {
        // Already closed by the athlete leaving.
      }
    },
  });
  return new Response(stream, { headers: COACH_PROGRESS_HEADERS });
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

function describeFailure(error: unknown): { message: string; status: number } {
  if (error instanceof FoodDescribeEmptyError) {
    return { message: error.message, status: 422 };
  }
  if (error instanceof FoodDescribeUnavailableError) {
    return { message: error.message, status: 503 };
  }
  // Name and message only: a gateway error carries the request body, the photo with it.
  console.error('[api/v1/food-log/describe]', describeCoachChatError(error));
  return { message: 'Impossible de décrire ce repas. Réessaie dans un instant.', status: 500 };
}
