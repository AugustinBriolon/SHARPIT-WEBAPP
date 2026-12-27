import { Ratelimit } from '@upstash/ratelimit';
import { redis } from '@sharpit/server/lib/redis';

/**
 * Sliding-window limiters keyed by athlete (and sometimes a sub-resource) —
 * generous enough that real use never approaches them, tight enough to cap
 * worst-case AI/DB cost from a single account.
 *
 * Default posture for `checkRateLimit` is fail-OPEN when Upstash isn't
 * configured or Redis errors. Callers that must not become an unbounded
 * surface (including `apiGeneral` via `rateLimitApiUser`, plus coach / AI /
 * sync / analyze) pass `{ failClosed: true }` and receive 503 when protection
 * is unavailable — except in local `development`, where limits are skipped
 * entirely so coaches and syncs stay usable without Upstash.
 *
 * Production must set `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`.
 */

if (!redis && process.env.NODE_ENV !== 'development') {
  console.error(
    '[rate-limit] UPSTASH_REDIS_REST_URL/TOKEN not configured — failClosed callers (incl. apiGeneral) reject with 503.',
  );
}

function limiter(requests: number, window: `${number} ${'s' | 'm' | 'h'}`, prefix: string) {
  if (!redis) {
    return null;
  }
  return new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(requests, window),
    prefix: `sharpit:${prefix}`,
    analytics: false,
  });
}

export const rateLimiters = {
  /**
   * Every request of an athlete's app: opening it reads some forty-five pages, and each change to the
   * plan read them again. 300 shut an athlete out for emptying their week by hand (2026-12-27).
   */
  apiGeneral: limiter(1500, '5 m', 'api'),
  /**
   * Sustained volume: real chat never approaches this. Agent loops that fire dozens of
   * turns in a few minutes still hit it; the short burst limiter below stops parallel storms.
   */
  coachChat: limiter(30, '10 m', 'coach-chat'),
  /**
   * Parallel stampede guard — Upstash counts atomically, so N concurrent starts only N pass.
   * 4 / 20 s ≈ a human sending / approving while a stream ends; blocks 8–13 req/min agent bursts
   * that otherwise burn the token budget without changing answer quality.
   */
  coachChatBurst: limiter(4, '20 s', 'coach-chat-burst'),
  /**
   * Photos joined to a coach question, a day (ADR-215). Checked only on a turn that carries one:
   * an image costs more than words and the dollar budget is read before the turn, not during.
   */
  coachPhoto: limiter(20, '24 h', 'coach-photo'),
  coachPlan: limiter(10, '1 h', 'coach-plan'),
  coachAdapt: limiter(10, '1 h', 'coach-adapt'),
  coachReview: limiter(5, '1 h', 'coach-review'),
  sessionAnalyze: limiter(20, '1 h', 'session-analyze'),
  activityNarrative: limiter(1, '10 m', 'activity-narrative'),
  providerSync: limiter(1, '2 m', 'provider-sync'),
  /** Open Food Facts lookups go out from our servers: one athlete must not spend everyone's quota. */
  foodSearch: limiter(20, '1 m', 'food-search'),
  /** A MyFitnessPal export rewrites years of days: a few tries an hour is plenty. */
  nutritionImport: limiter(5, '1 h', 'nutrition-import'),
  /** Coach reading of a past food-log day (LLM): regenerated per edit, a few an hour is real use. */
  nutritionReading: limiter(10, '1 h', 'nutrition-reading'),
  /** Free-text meal → foods (LLM): a handful of tries per hour is real use. */
  foodDescribe: limiter(20, '1 h', 'food-describe'),
  /** Double taps and client retries of a describe: each one is a paid model call. */
  foodDescribeBurst: limiter(3, '20 s', 'food-describe-burst'),
  /** Meals read while they are written (ADR-236): counted apart, so they never refuse the tap. */
  foodDescribeAhead: limiter(60, '1 h', 'food-describe-ahead'),
  foodDescribeAheadBurst: limiter(6, '20 s', 'food-describe-ahead-burst'),

  /** Journal taps are debounced on every client: a minute's worth is far above real use. */
  dayJournal: limiter(60, '1 m', 'day-journal'),
  /**
   * Apple Health is sent by the phone in batches — a first import spans a year: 12 batches of
   * days and one per 5 workouts, so ~70 calls for 300 sessions. 30 stopped a new athlete's
   * history months short (ADR-094); the background work per batch is bounded (ADR-092).
   */
  appleHealth: limiter(150, '10 m', 'apple-health'),
  /** Live strength sessions with HR — one POST per finished workout. */
  strengthLiveHr: limiter(30, '10 m', 'strength-live-hr'),
  /** « Donner un avis »: a few notes an hour is a talkative tester, more is a stuck button. */
  feedback: limiter(10, '1 h', 'feedback'),
  productEvents: limiter(60, '1 h', 'product-events'),
  /** A weight typed by hand: a few a day is an athlete correcting a typo. */
  bodyWeight: limiter(20, '1 h', 'body-weight'),
  /**
   * Guest athletes (ADR-190), keyed by caller address: the route has no Bearer to key on. An
   * address is not a person — a carrier's NAT, a club's Wi-Fi, a household — and a refusal sends
   * the first run to the sign-up wall: three a day did that to the athlete on their third try.
   * The cost brake is `guestCreateAll`.
   */
  guestCreate: limiter(30, '24 h', 'guest-create'),
  /** Every guest together: caps the coach weeks strangers can have written in an hour. */
  guestCreateAll: limiter(200, '1 h', 'guest-create-all'),
  /** sharpit.app visits from an AI assistant (ADR-195), keyed by caller address: a visitor reads a few pages. */
  aiReferral: limiter(30, '1 h', 'ai-referral'),
};

export type RateLimitCause = 'limited' | 'unavailable';

export type RateLimitResult =
  { ok: true } | { ok: false; retryAfterSeconds: number; cause: RateLimitCause };

const UNAVAILABLE_RETRY_AFTER_SECONDS = 60;

export type CheckRateLimitOptions = {
  /** When true, missing/broken Upstash rejects the request instead of allowing it. */
  failClosed?: boolean;
};

/** Local `next dev` never enforces quotas — Upstash optional. */
export function isRateLimitBypassed(): boolean {
  return process.env.NODE_ENV === 'development';
}

function unavailableRateLimitResult(): Extract<RateLimitResult, { ok: false }> {
  return {
    ok: false,
    cause: 'unavailable',
    retryAfterSeconds: UNAVAILABLE_RETRY_AFTER_SECONDS,
  };
}

function resolveMissingLimiter(failClosed: boolean): RateLimitResult {
  return failClosed ? unavailableRateLimitResult() : { ok: true };
}

function resolveLimitResult(result: { success: boolean; reset: number }): RateLimitResult {
  if (result.success) {
    return { ok: true };
  }

  const retryAfterSeconds = Math.max(1, Math.ceil((result.reset - Date.now()) / 1000));
  return { ok: false, cause: 'limited', retryAfterSeconds };
}

function resolveLimitError(failClosed: boolean, error: unknown): RateLimitResult {
  console.error(
    failClosed
      ? '[rate-limit] check failed, rejecting sensitive request:'
      : '[rate-limit] check failed, allowing request:',
    error,
  );
  return failClosed ? unavailableRateLimitResult() : { ok: true };
}

function formatRetryHint(retryAfterSeconds: number): string {
  if (retryAfterSeconds >= 60) {
    const minutes = Math.ceil(retryAfterSeconds / 60);
    return minutes === 1 ? 'dans 1 minute' : `dans ${minutes} minutes`;
  }
  return `dans ${retryAfterSeconds} secondes`;
}

/** `limiter` is null when Upstash isn't configured. */
export async function checkRateLimit(
  limiter: Ratelimit | null,
  key: string,
  options?: CheckRateLimitOptions,
): Promise<RateLimitResult> {
  if (isRateLimitBypassed()) {
    return { ok: true };
  }

  const failClosed = options?.failClosed === true;

  if (!limiter) {
    return resolveMissingLimiter(failClosed);
  }

  try {
    const result = await limiter.limit(key);
    return resolveLimitResult(result);
  } catch (error) {
    return resolveLimitError(failClosed, error);
  }
}

/**
 * Run several limiters in parallel; return the first refusal (burst before sustained when
 * both fire — the short window is what athletes should see on a stampede).
 */
export async function checkRateLimits(
  limiters: ReadonlyArray<Ratelimit | null>,
  key: string,
  options?: CheckRateLimitOptions,
): Promise<RateLimitResult> {
  const results = await Promise.all(limiters.map((entry) => checkRateLimit(entry, key, options)));
  return results.find((result) => !result.ok) ?? { ok: true };
}

export function rateLimitResponseBody(
  retryAfterSeconds: number,
  cause: RateLimitCause = 'limited',
) {
  if (cause === 'unavailable') {
    return {
      error:
        'Le coach est temporairement indisponible. Réessaie dans une minute — si ça continue, le service de protection n’est pas joignable.',
      retryAfterSeconds,
    };
  }
  return {
    error: `Tu as envoyé trop de messages d’affilée. Réessaie ${formatRetryHint(retryAfterSeconds)}.`,
    retryAfterSeconds,
  };
}

export function rateLimitHttpStatus(cause: RateLimitCause): 429 | 503 {
  return cause === 'unavailable' ? 503 : 429;
}

/**
 * Convenience for route handlers after `checkRateLimit`. `limitedError` replaces the generic
 * « trop de messages » for a cap that has its own words (a daily photo cap); an unavailable
 * limiter keeps its own message and 503.
 */
export function rateLimitJsonResponse(
  result: Extract<RateLimitResult, { ok: false }>,
  limitedError?: string,
) {
  const body = rateLimitResponseBody(result.retryAfterSeconds, result.cause);
  return {
    body: limitedError && result.cause === 'limited' ? { ...body, error: limitedError } : body,
    status: rateLimitHttpStatus(result.cause),
  };
}
