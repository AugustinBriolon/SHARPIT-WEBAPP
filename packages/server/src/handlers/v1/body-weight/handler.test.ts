import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ getCurrentAthleteId: vi.fn() }));
const consent = vi.hoisted(() => ({ athleteHasHealthDataConsent: vi.fn() }));
const limit = vi.hoisted(() => ({
  checkRateLimit: vi.fn(),
  rateLimitJsonResponse: vi.fn(() => ({ body: { code: 'RATE_LIMITED' }, status: 429 })),
  rateLimiters: { bodyWeight: 'bodyWeight' },
}));
const db = vi.hoisted(() => ({ prisma: { dailyHealth: { upsert: vi.fn() } } }));

vi.mock('@sharpit/server/lib/auth/current-athlete', () => auth);
vi.mock('@sharpit/server/lib/privacy/consent-store', () => consent);
vi.mock('@sharpit/server/lib/rate-limit', () => limit);
vi.mock('@sharpit/db/client', () => db);

const { POST } = await import('./handler');

const post = (body: unknown) =>
  POST(
    new NextRequest('https://api.test/api/v1/body-weight', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  );

describe('POST /api/v1/body-weight', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.getCurrentAthleteId.mockResolvedValue('athlete-1');
    consent.athleteHasHealthDataConsent.mockResolvedValue(true);
    limit.checkRateLimit.mockResolvedValue({ ok: true });
  });

  it("writes the typed weight on the day's row", async () => {
    const res = await post({ date: '2026-12-13', weightKg: 68 });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ apiVersion: 1, weightKg: 68 });
    expect(db.prisma.dailyHealth.upsert).toHaveBeenCalledWith({
      where: {
        athleteId_date: { athleteId: 'athlete-1', date: new Date('2026-12-13T00:00:00.000Z') },
      },
      create: { athleteId: 'athlete-1', date: new Date('2026-12-13T00:00:00.000Z'), weightKg: 68 },
      update: { weightKg: 68 },
    });
  });

  it('refuses a weight no body has and a malformed day', async () => {
    expect((await post({ date: '2026-12-13', weightKg: 5 })).status).toBe(400);
    expect((await post({ date: '13/12/2026', weightKg: 68 })).status).toBe(400);
    expect(db.prisma.dailyHealth.upsert).not.toHaveBeenCalled();
  });

  it('writes nothing without the health consent', async () => {
    consent.athleteHasHealthDataConsent.mockResolvedValue(false);
    expect((await post({ date: '2026-12-13', weightKg: 68 })).status).toBe(403);
    expect(db.prisma.dailyHealth.upsert).not.toHaveBeenCalled();
  });

  it('is held by the rate limit', async () => {
    limit.checkRateLimit.mockResolvedValue({ ok: false });
    expect((await post({ date: '2026-12-13', weightKg: 68 })).status).toBe(429);
    expect(db.prisma.dailyHealth.upsert).not.toHaveBeenCalled();
  });
});
