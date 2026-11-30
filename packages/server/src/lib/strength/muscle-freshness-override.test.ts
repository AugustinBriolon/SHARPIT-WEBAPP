import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, unknown>();
const redis = vi.hoisted(() => ({ set: vi.fn(), del: vi.fn(), mget: vi.fn() }));
vi.mock('@sharpit/server/lib/redis', () => ({ redis }));
vi.mock('@sharpit/db/client', () => ({ prisma: {} }));

const {
  OVERRIDE_TTL_SECONDS,
  formatMuscleFreshnessBlock,
  loadMuscleFreshnessOverrides,
  setMuscleFreshnessOverride,
} = await import('./muscle-freshness-override');
const { applyFreshnessOverrides, MUSCLES } = await import('./muscle-freshness');

const NOW = new Date('2026-11-30T10:00:00.000Z');

describe('muscle freshness overrides', () => {
  beforeEach(() => {
    store.clear();
    redis.set.mockImplementation(async (key: string, value: unknown) => store.set(key, value));
    redis.del.mockImplementation(async (key: string) => store.delete(key));
    redis.mget.mockImplementation(async (...keys: string[]) =>
      keys.map((key) => store.get(key) ?? null),
    );
  });

  it('keeps the athlete’s word for 48 hours, clamped to 0–100', async () => {
    await setMuscleFreshnessOverride('a1', 'quads', 140, NOW);
    expect(redis.set).toHaveBeenCalledWith(
      'muscle-freshness:override:a1:quads',
      JSON.stringify({ freshnessPct: 100, at: NOW.toISOString() }),
      { ex: OVERRIDE_TTL_SECONDS },
    );
    expect(OVERRIDE_TTL_SECONDS).toBe(48 * 3600);
  });

  it('reads back only the muscles set, and forgets one given back', async () => {
    await setMuscleFreshnessOverride('a1', 'quads', 45, NOW);
    await setMuscleFreshnessOverride('a1', 'calves', 30, NOW);
    await setMuscleFreshnessOverride('a1', 'calves', null, NOW);
    expect(await loadMuscleFreshnessOverrides('a1')).toEqual({
      quads: { freshnessPct: 45, at: NOW.toISOString() },
    });
  });

  it('reads no override when Redis fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    redis.mget.mockRejectedValueOnce(new Error('down'));
    expect(await loadMuscleFreshnessOverrides('a1')).toEqual({});
  });
});

describe('the athlete’s word over the computation', () => {
  const computed = MUSCLES.map((muscle) => ({
    muscle,
    freshnessPct: 95,
    state: 'recovered' as const,
    lastLoadedAt: null,
  }));

  it('replaces the muscle set, its state with it, and leaves the others', () => {
    const muscles = applyFreshnessOverrides(computed, {
      quads: { freshnessPct: 35, at: NOW.toISOString() },
    });
    const quads = muscles.find((entry) => entry.muscle === 'quads');
    expect(quads).toEqual({
      muscle: 'quads',
      freshnessPct: 35,
      state: 'exhausted',
      lastLoadedAt: null,
      overriddenAt: NOW.toISOString(),
    });
    expect(muscles.find((entry) => entry.muscle === 'calves')?.freshnessPct).toBe(95);
  });

  it('tells the plan which muscles to spare, and says nothing when all are fresh', () => {
    const muscles = applyFreshnessOverrides(computed, {
      quads: { freshnessPct: 35, at: NOW.toISOString() },
    }).map((entry) =>
      entry.muscle === 'calves'
        ? { ...entry, freshnessPct: 60, state: 'fatigued' as const }
        : entry,
    );
    const block = formatMuscleFreshnessBlock(muscles);
    expect(block).toContain("- quadriceps : 35 % (dit par l'athlète)");
    expect(block).toContain('- mollets : 60 %');
    expect(block.indexOf('quadriceps')).toBeLessThan(block.indexOf('mollets'));
    expect(block).toContain('aucune séance de renfo lourde');
    expect(formatMuscleFreshnessBlock(computed)).toBe('');
  });
});
