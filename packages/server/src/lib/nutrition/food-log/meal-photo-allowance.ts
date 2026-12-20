import { isRateLimitBypassed } from '@sharpit/server/lib/rate-limit';
import { redis } from '@sharpit/server/lib/redis';

/**
 * How many meal photos an athlete may still have read (ADR-216): three per rolling seven days
 * on Free, twenty per rolling 24 hours on Pro. Only a read that succeeded is counted: the
 * handler reserves one before the model call, in one atomic step so requests sent together
 * cannot all take the last one, and gives it back when the read fails. Each read is kept with
 * its instant, so the window truly rolls and `nextAt` is exact.
 */

export type MealPhotoTier = 'free' | 'pro';

export type MealPhotoQuota = {
  tier: MealPhotoTier;
  limit: number;
  remaining: number;
  window: 'week' | 'day';
  /** The instant one more photo opens; null while one is left. */
  nextAt: string | null;
};

const HOUR_MS = 3_600_000;
const ALLOWANCE = {
  free: { limit: 3, window: 'week', windowMs: 7 * 24 * HOUR_MS },
  pro: { limit: 20, window: 'day', windowMs: 24 * HOUR_MS },
} as const;
/** The longest window: a read older than this counts for no tier. */
const KEEP_MS = ALLOWANCE.free.windowMs;

/** What the athlete reads at the cap; the app offers Pro (Free) or words (Pro) beside it. */
export const MEAL_PHOTO_CAP_COPY: Record<MealPhotoTier, string> = {
  free: 'Tu as utilisé tes 3 photos de la semaine.',
  pro: "Tu as atteint la limite de photos pour aujourd'hui. Décris ton repas en quelques mots.",
};

/** The quota at `now`, from the instants of the successful reads. */
export function mealPhotoQuota(
  readsAt: number[],
  tier: MealPhotoTier,
  now: number,
): MealPhotoQuota {
  const { limit, window, windowMs } = ALLOWANCE[tier];
  const counted = readsAt.filter((at) => at > now - windowMs).sort((a, b) => a - b);
  const remaining = Math.max(0, limit - counted.length);
  // One more opens when the count falls under the limit: when the oldest counted read leaves
  // the window, or a later one when more than the limit are counted (a Pro athlete back on Free).
  const opensWith = counted[counted.length - limit];
  return {
    tier,
    limit,
    remaining,
    window,
    nextAt:
      remaining > 0 || opensWith === undefined
        ? null
        : new Date(opensWith + windowMs).toISOString(),
  };
}

const keyOf = (athleteId: string) => `sharpit:meal-photo:${athleteId}`;
/** A member is « instant:unique »: two reads in the same millisecond stay two. */
const instantOf = (member: string) => Number(String(member).split(':')[0]);

/**
 * The allowance, spending nothing. Null when it cannot be read (Upstash missing or failing):
 * the caller refuses rather than read photos uncounted, as the AI limiters fail closed. Local
 * development counts nothing, as `checkRateLimit` does.
 */
export async function readMealPhotoQuota(
  athleteId: string,
  tier: MealPhotoTier,
  now: number = Date.now(),
): Promise<MealPhotoQuota | null> {
  if (isRateLimitBypassed()) {
    return mealPhotoQuota([], tier, now);
  }
  if (!redis) {
    return null;
  }
  try {
    const members = await redis.zrange<string[]>(keyOf(athleteId), now - KEEP_MS, '+inf', {
      byScore: true,
    });
    return mealPhotoQuota(members.map(instantOf), tier, now);
  } catch (error) {
    console.error('[meal-photo-allowance] read failed:', error);
    return null;
  }
}

/** A photo held for a read in flight; `member` is what `releaseMealPhoto` gives back. */
export type MealPhotoReservation = {
  /** False at the cap: `quota` then says when the next photo opens. */
  reserved: boolean;
  /** The quota once this read is counted. */
  quota: MealPhotoQuota;
  member: string | null;
};

/**
 * Drops what no tier counts any more, counts the reads of the tier's window and adds this one
 * only under the limit: one step for Redis, so two requests never both take the last photo.
 * KEYS[1] the set; ARGV: oldest kept score, window start (exclusive), limit, now, member, TTL (s).
 */
const RESERVE_SCRIPT = `
redis.call('ZREMRANGEBYSCORE', KEYS[1], 0, ARGV[1])
local reserved = 0
if redis.call('ZCOUNT', KEYS[1], '(' .. ARGV[2], '+inf') < tonumber(ARGV[3]) then
  redis.call('ZADD', KEYS[1], ARGV[4], ARGV[5])
  redis.call('EXPIRE', KEYS[1], ARGV[6])
  reserved = 1
end
return { reserved, redis.call('ZRANGE', KEYS[1], 0, -1) }
`;

/**
 * Takes one photo of the allowance when one is left. Null when the store cannot answer: the
 * caller refuses, as for `readMealPhotoQuota`.
 * shortcut: a function killed between reserve and release keeps a failed photo counted; move the
 * release to a queue if such losses show up.
 */
export async function reserveMealPhoto(
  athleteId: string,
  tier: MealPhotoTier,
  now: number = Date.now(),
): Promise<MealPhotoReservation | null> {
  if (isRateLimitBypassed()) {
    return { reserved: true, quota: mealPhotoQuota([], tier, now), member: null };
  }
  if (!redis) {
    return null;
  }
  const member = `${now}:${crypto.randomUUID()}`;
  try {
    const [reserved, members] = await redis.eval<(string | number)[], [number, string[]]>(
      RESERVE_SCRIPT,
      [keyOf(athleteId)],
      [
        now - KEEP_MS,
        now - ALLOWANCE[tier].windowMs,
        ALLOWANCE[tier].limit,
        now,
        member,
        KEEP_MS / 1000,
      ],
    );
    return {
      reserved: reserved === 1,
      quota: mealPhotoQuota(members.map(instantOf), tier, now),
      member: reserved === 1 ? member : null,
    };
  } catch (error) {
    console.error('[meal-photo-allowance] reserve failed:', error);
    return null;
  }
}

/** Gives back the photo of a read that failed. Never throws: the failure is what gets answered. */
export async function releaseMealPhoto(
  athleteId: string,
  reservation: MealPhotoReservation | null | undefined,
): Promise<void> {
  const member = reservation?.member ?? null;
  if (!redis || member === null) {
    return;
  }
  try {
    await redis.zrem(keyOf(athleteId), member);
  } catch (error) {
    console.error('[meal-photo-allowance] release failed:', error);
  }
}
