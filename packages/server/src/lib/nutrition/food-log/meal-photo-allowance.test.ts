import { beforeEach, describe, expect, it, vi } from 'vitest';

/** The sorted-set commands the allowance uses, over one array per key. */
const store = vi.hoisted(() => new Map<string, { score: number; member: string }[]>());
const bypassed = vi.hoisted(() => ({ value: false }));
const broken = vi.hoisted(() => ({ value: false }));
vi.mock('@sharpit/server/lib/redis', () => ({
  redis: {
    // The reserve script's steps, run without a pause in between as Redis runs a script.
    eval: async (
      _script: string,
      [key]: [string],
      [oldest, windowStart, limit, now, member]: [number, number, number, number, string],
    ) => {
      if (broken.value) {
        throw new Error('redis down');
      }
      const kept = (store.get(key) ?? []).filter((entry) => entry.score > oldest);
      const reserved = kept.filter((entry) => entry.score > windowStart).length < limit;
      if (reserved) {
        kept.push({ score: now, member });
      }
      store.set(key, kept);
      return [reserved ? 1 : 0, kept.map((entry) => entry.member)];
    },
    zrem: async (key: string, member: string) => {
      store.set(
        key,
        (store.get(key) ?? []).filter((entry) => entry.member !== member),
      );
    },
    zrange: async (key: string, min: number) => {
      if (broken.value) {
        throw new Error('redis down');
      }
      return (store.get(key) ?? [])
        .filter((entry) => entry.score >= min)
        .map((entry) => entry.member);
    },
  },
}));
vi.mock('@sharpit/server/lib/rate-limit', () => ({
  isRateLimitBypassed: () => bypassed.value,
}));

import {
  mealPhotoQuota,
  readMealPhotoQuota,
  releaseMealPhoto,
  reserveMealPhoto,
  type MealPhotoTier,
} from './meal-photo-allowance';

const HOUR = 3_600_000;
const WINDOW = { free: 7 * 24 * HOUR, pro: 24 * HOUR };
const LIMIT = { free: 3, pro: 20 };

/** A seeded generator: a failing sequence can be replayed. */
function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296;
    return state / 4_294_967_296;
  };
}

describe('meal photo allowance', () => {
  beforeEach(() => {
    store.clear();
    bypassed.value = false;
    broken.value = false;
  });

  it('gives Free three photos per rolling week and Pro twenty per rolling day', () => {
    expect(mealPhotoQuota([], 'free', 0)).toEqual({
      tier: 'free',
      limit: 3,
      remaining: 3,
      window: 'week',
      nextAt: null,
    });
    expect(mealPhotoQuota([], 'pro', 0)).toMatchObject({ limit: 20, remaining: 20, window: 'day' });
  });

  it('names the instant the next photo opens once the allowance is spent', () => {
    const now = 10 * 24 * HOUR;
    const reads = [now - 3 * HOUR, now - 50 * HOUR, now - 100 * HOUR];
    expect(mealPhotoQuota(reads, 'free', now)).toMatchObject({
      remaining: 0,
      nextAt: new Date(now - 100 * HOUR + WINDOW.free).toISOString(),
    });
    // With one over the limit counted, one more opens only when the second oldest has left.
    expect(mealPhotoQuota([...reads, now - 120 * HOUR], 'free', now).nextAt).toBe(
      new Date(now - 100 * HOUR + WINDOW.free).toISOString(),
    );
  });

  it.each(['free', 'pro'] as const)(
    'holds over 2 000 random sequences of reads, failures and waits (%s)',
    async (tier: MealPhotoTier) => {
      const random = seeded(tier === 'free' ? 20261220 : 97);
      for (let run = 0; run < 2_000; run += 1) {
        const athleteId = `${tier}-${run}`;
        let now = 1_800_000_000_000 + Math.floor(random() * WINDOW.free);
        const successes: number[] = [];
        for (let step = 0; step < 4 + Math.floor(random() * 40); step += 1) {
          const before = await readMealPhotoQuota(athleteId, tier, now);
          const counted = successes.filter((at) => at > now - WINDOW[tier]);
          expect(before!.remaining).toBe(Math.max(0, LIMIT[tier] - counted.length));
          expect(before!.remaining).toBeGreaterThanOrEqual(0);
          expect(before!.remaining).toBeLessThanOrEqual(LIMIT[tier]);
          expect(before!.nextAt).toBe(
            before!.remaining > 0
              ? null
              : new Date(Math.min(...counted) + WINDOW[tier]).toISOString(),
          );

          const dice = random();
          if (dice < 0.7) {
            const held = await reserveMealPhoto(athleteId, tier, now);
            // At the cap nothing is taken, and the refusal says when the next one opens.
            expect(held!.reserved).toBe(before!.remaining > 0);
            expect(held!.quota.remaining).toBe(Math.max(0, before!.remaining - 1));
            if (!held!.reserved) {
              expect(held!.quota).toEqual(before);
            } else if (dice < 0.45) {
              // A read that succeeded: the reservation stays.
              successes.push(now);
            } else {
              // A read that failed: giving it back leaves nothing changed.
              await releaseMealPhoto(athleteId, held!);
              expect(await readMealPhotoQuota(athleteId, tier, now)).toEqual(before);
            }
          } else {
            now += Math.floor(random() * WINDOW[tier] * 0.6);
          }
        }
      }
    },
    60_000,
  );

  it('opens exactly at nextAt, not a millisecond before', async () => {
    const start = 1_800_000_000_000;
    for (const offset of [0, 1, 2]) {
      await reserveMealPhoto('ath', 'free', start + offset * HOUR);
    }
    const spent = await readMealPhotoQuota('ath', 'free', start + 3 * HOUR);
    const opensAt = Date.parse(spent!.nextAt!);
    expect(opensAt).toBe(start + WINDOW.free);
    expect((await readMealPhotoQuota('ath', 'free', opensAt - 1))!.remaining).toBe(0);
    expect((await readMealPhotoQuota('ath', 'free', opensAt))!.remaining).toBe(1);
  });

  it('lets exactly one of three requests sent together take the last photo', async () => {
    const now = 1_800_000_000_000;
    await reserveMealPhoto('ath', 'free', now - 2 * HOUR);
    await reserveMealPhoto('ath', 'free', now - HOUR);

    const together = await Promise.all([0, 1, 2].map(() => reserveMealPhoto('ath', 'free', now)));

    expect(together.filter((held) => held!.reserved)).toHaveLength(1);
    expect(together.filter((held) => held!.member !== null)).toHaveLength(1);
    expect(together.every((held) => held!.quota.remaining === 0)).toBe(true);
    expect((await readMealPhotoQuota('ath', 'free', now))!.remaining).toBe(0);
  });

  it('gives a failed photo back to the request that held it', async () => {
    const now = 1_800_000_000_000;
    const held = await reserveMealPhoto('ath', 'free', now);
    expect(held!.quota.remaining).toBe(2);
    await releaseMealPhoto('ath', held!);
    expect((await readMealPhotoQuota('ath', 'free', now))!.remaining).toBe(3);
  });

  it('answers null when the store cannot answer, so the caller refuses', async () => {
    broken.value = true;
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await readMealPhotoQuota('ath', 'pro')).toBeNull();
    expect(await reserveMealPhoto('ath', 'pro')).toBeNull();
    logged.mockRestore();
  });

  it('counts nothing in local development', async () => {
    bypassed.value = true;
    const held = await reserveMealPhoto('ath', 'free');
    expect(held).toMatchObject({ reserved: true, member: null });
    await releaseMealPhoto('ath', held!);
    expect(store.size).toBe(0);
    expect((await readMealPhotoQuota('ath', 'free'))!.remaining).toBe(3);
  });
});
