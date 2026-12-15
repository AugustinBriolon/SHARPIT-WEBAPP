import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, unknown>();
const redis = {
  get: vi.fn(async (key: string) => store.get(key) ?? null),
  set: vi.fn(async (key: string, value: unknown) => {
    store.set(key, value);
    return 'OK';
  }),
};
vi.mock('@sharpit/server/lib/redis', () => ({ redis }));

const { loadNeonBill, resetNeonBillFailure } = await import('./neon-bill');

const fetchMock = vi.fn();

describe('loadNeonBill', () => {
  beforeEach(() => {
    store.clear();
    resetNeonBillFailure();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('NEON_API_KEY', 'test-key');
    vi.stubEnv('NEON_PROJECT_ID', 'test-project');
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  const answer = () =>
    new Response(
      JSON.stringify({
        project: {
          compute_time_seconds: 36_000,
          synthetic_storage_size: 2e9,
          consumption_period_start: '2026-12-01T00:00:00Z',
          consumption_period_end: '2026-12-31T00:00:00Z',
        },
      }),
    );

  it('prices the period from Neon and asks Neon once a day', async () => {
    fetchMock.mockResolvedValue(answer());
    const midPeriod = Date.parse('2026-12-16T00:00:00Z');
    const first = await loadNeonBill(midPeriod);
    const second = await loadNeonBill(midPeriod);
    // 10 CU-hours in 15 of 30 days (1.06 $), 2 GB (0.70 $ a month)
    expect(first).toEqual({
      label: 'Neon',
      usd: expect.closeTo(2.82, 6),
      soFarUsd: expect.closeTo(1.41, 6),
    });
    expect(second).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(redis.set).toHaveBeenCalledWith('admin:neon-bill:v3', first, { ex: 86_400 });
  });

  it('shows no line when Neon cannot be read, and waits an hour before asking again', async () => {
    fetchMock.mockResolvedValue(new Response('', { status: 503 }));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const now = Date.now();
    expect(await loadNeonBill(now)).toBeNull();
    expect(await loadNeonBill(now + 60_000)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('asks nothing without the API key', async () => {
    vi.stubEnv('NEON_API_KEY', '');
    expect(await loadNeonBill()).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
