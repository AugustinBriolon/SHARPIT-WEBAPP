import { athleteTimeZone, localDayAndMinute } from '@sharpit/server/lib/athlete-time-zone';
import { redis } from '@sharpit/server/lib/redis';
import { sendPushToAthlete, type PushDeliveryResult } from '@sharpit/server/lib/push/athlete-push';
import type { ApnsPayload } from '@sharpit/server/lib/push/apns';

/**
 * Quiet hours on the athlete's own clock: a push that can wait (a session done, a source to
 * reconnect, the weekly review, the day's target) is held from 21:30 to 07:00 and sent at the
 * next slot instead of waking anyone — or being lost.
 */
export const QUIET_FROM_MINUTE = 21 * 60 + 30;
export const QUIET_UNTIL_MINUTE = 7 * 60;

/** A held push outlives one night and the morning's syncs, not more: by then it is old news. */
const DEFERRED_TTL_SECONDS = 2 * 24 * 3600;
const MAX_DEFERRED = 10;

const deferredKey = (athleteId: string) => `push:deferred:${athleteId}`;

export type TimedDelivery = PushDeliveryResult & { deferred: boolean };

export function isQuietMinute(minute: number): boolean {
  return minute >= QUIET_FROM_MINUTE || minute < QUIET_UNTIL_MINUTE;
}

/** The athlete's day and minute now, on their own time zone. */
export async function athleteClock(athleteId: string, now: Date = new Date()) {
  const timeZone = await athleteTimeZone(athleteId);
  return { timeZone, ...localDayAndMinute(now, timeZone) };
}

/**
 * Sends now, or holds the push until the athlete's quiet hours end. Without Redis (local
 * development) nothing can be held, so it goes out at once.
 */
export async function sendWhenAwake(
  athleteId: string,
  payload: ApnsPayload,
  now: Date = new Date(),
): Promise<TimedDelivery> {
  const { minute } = await athleteClock(athleteId, now);
  if (redis && isQuietMinute(minute)) {
    const key = deferredKey(athleteId);
    await redis.rpush(key, payload);
    await redis.expire(key, DEFERRED_TTL_SECONDS);
    return { sent: 0, failed: 0, deactivated: 0, deferred: true };
  }
  return { ...(await sendPushToAthlete(athleteId, payload)), deferred: false };
}

/** Sends what quiet hours held, once they are over. Returns how many went out. Never throws. */
export async function flushDeferredPushes(
  athleteId: string,
  now: Date = new Date(),
): Promise<number> {
  if (!redis) {
    return 0;
  }
  try {
    const { minute } = await athleteClock(athleteId, now);
    if (isQuietMinute(minute)) {
      return 0;
    }
    const held = (await redis.lpop<ApnsPayload[]>(deferredKey(athleteId), MAX_DEFERRED)) ?? [];
    let sent = 0;
    for (const payload of held) {
      sent += (await sendPushToAthlete(athleteId, payload)).sent > 0 ? 1 : 0;
    }
    return sent;
  } catch (error) {
    console.error('[push] deferred flush', athleteId, error);
    return 0;
  }
}
