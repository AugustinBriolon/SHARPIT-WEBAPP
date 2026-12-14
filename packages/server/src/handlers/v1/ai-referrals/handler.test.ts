import { beforeEach, describe, expect, it, vi } from 'vitest';

const upsert = vi.fn();
const checkRateLimit = vi.fn();

vi.mock('@sharpit/db/client', () => ({ prisma: { aiReferralVisit: { upsert } } }));
vi.mock('@sharpit/server/lib/rate-limit', () => ({
  checkRateLimit: (...args: unknown[]) => checkRateLimit(...args),
  rateLimiters: { aiReferral: {} },
}));

function beacon(body: unknown) {
  return new Request('https://api.sharpit.app/api/v1/ai-referrals', {
    method: 'POST',
    headers: { 'content-type': 'text/plain', 'x-forwarded-for': '203.0.113.7' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  checkRateLimit.mockResolvedValue({ ok: true });
});

describe('POST /api/v1/ai-referrals', () => {
  it('counts a visit per day, assistant and page', async () => {
    const { POST } = await import('./handler');

    const response = await POST(beacon({ source: 'chatgpt', path: '/guides/vfc-basse' }));

    expect(response.status).toBe(204);
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          source: 'chatgpt',
          path: '/guides/vfc-basse',
          visits: 1,
        }),
        update: { visits: { increment: 1 } },
      }),
    );
    expect(checkRateLimit).toHaveBeenCalledWith({}, '203.0.113.7', { failClosed: true });
  });

  it('refuses an unknown assistant, a full URL or a body that is not JSON', async () => {
    const { POST } = await import('./handler');

    for (const body of [
      { source: 'google', path: '/' },
      { source: 'claude', path: 'https://evil.example/' },
      'not json',
    ]) {
      expect((await POST(beacon(body))).status).toBe(400);
    }
    expect(upsert).not.toHaveBeenCalled();
  });

  it('drops a visit past the address limit without counting it', async () => {
    checkRateLimit.mockResolvedValue({ ok: false });
    const { POST } = await import('./handler');

    expect((await POST(beacon({ source: 'claude', path: '/' }))).status).toBe(204);
    expect(upsert).not.toHaveBeenCalled();
  });
});
