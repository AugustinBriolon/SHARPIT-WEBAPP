import { redis } from '@sharpit/server/lib/redis';

/**
 * A coach answer outlives its connection (ADR-156). A dropped network or an app sent to the
 * background used to abort the request, and the model with it: the athlete came back to a
 * half answer. Now the turn runs to its end and is saved whatever the connection does; only the
 * athlete's Stop ends it early, said through Redis since the stop reaches another invocation.
 *
 * Without Redis (local development) there is nothing to say a stop with: the turn keeps the old
 * behaviour and ends with its request.
 */

/** Longer than the route's 300 s `maxDuration`: a flag never outlives the turn it is about. */
const TURN_TTL_SECONDS = 330;
/** How often a running turn looks for a stop. A stop lands within this much. */
const STOP_POLL_MS = 1500;

const runningKey = (conversationId: string) => `coach:turn:running:${conversationId}`;
const stopKey = (conversationId: string) => `coach:turn:stop:${conversationId}`;

export function canOutliveTheRequest(): boolean {
  return redis !== null;
}

/** Marks the conversation's turn as running; a stop left by an earlier turn is cleared. */
export async function markTurnRunning(conversationId: string): Promise<void> {
  if (!redis) {
    return;
  }
  await Promise.all([
    redis.set(runningKey(conversationId), 1, { ex: TURN_TTL_SECONDS }),
    redis.del(stopKey(conversationId)),
  ]);
}

export async function markTurnEnded(conversationId: string): Promise<void> {
  if (!redis) {
    return;
  }
  await Promise.all([redis.del(runningKey(conversationId)), redis.del(stopKey(conversationId))]);
}

export async function isTurnRunning(conversationId: string): Promise<boolean> {
  if (!redis) {
    return false;
  }
  return (await redis.get(runningKey(conversationId))) !== null;
}

/** The athlete's Stop, heard by the invocation running the turn. */
export async function requestTurnStop(conversationId: string): Promise<void> {
  if (!redis) {
    return;
  }
  await redis.set(stopKey(conversationId), 1, { ex: TURN_TTL_SECONDS });
}

/**
 * An abort signal that fires when the athlete stops the turn, never when the connection drops.
 * `dispose` ends the polling once the turn is over.
 */
export function turnStopSignal(
  conversationId: string,
  pollMs: number = STOP_POLL_MS,
): { signal: AbortSignal; dispose: () => void } {
  const controller = new AbortController();
  const client = redis;
  if (!client) {
    return { signal: controller.signal, dispose: () => {} };
  }
  const timer = setInterval(() => {
    void client
      .get(stopKey(conversationId))
      .then((stop) => {
        if (stop !== null && !controller.signal.aborted) {
          controller.abort(new Error('stopped by the athlete'));
        }
      })
      .catch(() => {
        // A failed read is not a stop: the turn goes on.
      });
  }, pollMs);
  return { signal: controller.signal, dispose: () => clearInterval(timer) };
}
