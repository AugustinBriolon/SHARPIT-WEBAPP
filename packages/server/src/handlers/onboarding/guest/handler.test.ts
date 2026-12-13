import { beforeEach, describe, expect, it, vi } from 'vitest';

const guests = vi.hoisted(() => ({ createGuestAthlete: vi.fn() }));
const limit = vi.hoisted(() => ({
  checkRateLimit: vi.fn(),
  rateLimitJsonResponse: vi.fn((result: { cause: string }) => ({
    body: {},
    status: result.cause === 'unavailable' ? 503 : 429,
  })),
  rateLimiters: { guestCreate: 'perAddress', guestCreateAll: 'all' },
}));

vi.mock('@sharpit/server/lib/auth/guest-athlete', () => guests);
vi.mock('@sharpit/server/lib/rate-limit', () => limit);

const { POST } = await import('./handler');

const post = () =>
  POST(
    new Request('https://api.test/api/v1/onboarding/guest', {
      method: 'POST',
      headers: { 'x-forwarded-for': '203.0.113.7, 10.0.0.1' },
    }),
  );

describe('POST /api/v1/onboarding/guest', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    limit.checkRateLimit.mockResolvedValue({ ok: true });
    guests.createGuestAthlete.mockResolvedValue({ token: 'sg_token' });
  });

  it('opens a guest, limited by address then for everyone, failing closed', async () => {
    const res = await post();
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ apiVersion: 1, guestToken: 'sg_token' });
    expect(limit.checkRateLimit.mock.calls).toEqual([
      ['perAddress', '203.0.113.7', { failClosed: true }],
      ['all', 'all', { failClosed: true }],
    ]);
  });

  it('creates nothing past the address limit', async () => {
    limit.checkRateLimit.mockResolvedValueOnce({
      ok: false,
      cause: 'limited',
      retryAfterSeconds: 9,
    });
    expect((await post()).status).toBe(429);
    expect(guests.createGuestAthlete).not.toHaveBeenCalled();
  });

  it('creates nothing past the ceiling or without the limiter', async () => {
    limit.checkRateLimit
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: false, cause: 'unavailable', retryAfterSeconds: 60 });
    expect((await post()).status).toBe(503);
    expect(guests.createGuestAthlete).not.toHaveBeenCalled();
  });
});
