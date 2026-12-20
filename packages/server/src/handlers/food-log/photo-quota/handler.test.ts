import { beforeEach, describe, expect, it, vi } from 'vitest';

const getCurrentAthleteId = vi.fn();
const isProAthlete = vi.fn();
const readMealPhotoQuota = vi.fn();

vi.mock('@sharpit/app/lib/next/await-request', () => ({ awaitRequest: async () => undefined }));
vi.mock('@sharpit/server/lib/auth/current-athlete', () => ({ getCurrentAthleteId }));
vi.mock('@sharpit/server/lib/access/is-pro-athlete', () => ({ isProAthlete }));
vi.mock('@sharpit/server/lib/nutrition/food-log/meal-photo-allowance', () => ({
  readMealPhotoQuota,
}));
vi.mock('@sharpit/server/lib/rate-limit', () => ({
  rateLimitJsonResponse: () => ({ body: { error: 'Indisponible' }, status: 503 }),
}));

describe('GET /api/v1/food-log/photo-quota', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCurrentAthleteId.mockResolvedValue('ath-1');
  });

  it.each([
    [false, 'free'],
    [true, 'pro'],
  ])("answers the athlete's own allowance (Pro: %s)", async (isPro, tier) => {
    const quota = { tier, limit: 3, remaining: 0, window: 'week', nextAt: '2026-12-24T08:00:00Z' };
    isProAthlete.mockResolvedValue(isPro);
    readMealPhotoQuota.mockResolvedValue(quota);
    const { GET } = await import('./handler');
    const response = await GET();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(quota);
    expect(readMealPhotoQuota).toHaveBeenCalledWith('ath-1', tier);
  });

  it('answers 401 without a session, reading nothing', async () => {
    getCurrentAthleteId.mockRejectedValue(new Error('no session'));
    const { GET } = await import('./handler');
    expect((await GET()).status).toBe(401);
    expect(readMealPhotoQuota).not.toHaveBeenCalled();
  });

  it('answers 503 when the allowance cannot be read', async () => {
    isProAthlete.mockResolvedValue(true);
    readMealPhotoQuota.mockResolvedValue(null);
    const { GET } = await import('./handler');
    expect((await GET()).status).toBe(503);
  });
});
