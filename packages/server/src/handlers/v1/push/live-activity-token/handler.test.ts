import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { prisma } from '@sharpit/db/client';
import * as authModule from '@sharpit/server/lib/auth/current-athlete';

vi.mock('@sharpit/db/client', () => ({
  prisma: { liveActivityToken: { findUnique: vi.fn(), upsert: vi.fn(), deleteMany: vi.fn() } },
}));
vi.mock('@sharpit/server/lib/redis', () => ({ redis: null }));
vi.mock('@sharpit/server/lib/auth/current-athlete', () => ({ getCurrentAthleteId: vi.fn() }));
vi.mock('@sharpit/server/lib/rate-limit', () => ({
  rateLimiters: { apiGeneral: {} },
  checkRateLimit: vi.fn().mockResolvedValue({ ok: true }),
  rateLimitJsonResponse: vi.fn(),
}));

const { POST, DELETE } = await import('./handler');
const token = 'ab'.repeat(40);
const post = (body: unknown) =>
  POST(
    new NextRequest('https://sharpit.app/api/v1/push/live-activity-token', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  );

describe('/api/v1/push/live-activity-token', () => {
  beforeEach(() => vi.clearAllMocks());

  it('refuses an unknown kind', async () => {
    expect((await post({ token, kind: 'coach' })).status).toBe(400);
  });

  it('registers a sandbox token for a debug build', async () => {
    vi.mocked(authModule.getCurrentAthleteId).mockResolvedValueOnce('ath-1');
    vi.mocked(prisma.liveActivityToken.findUnique).mockResolvedValueOnce(null);
    vi.mocked(prisma.liveActivityToken.upsert).mockResolvedValueOnce({ id: 't1' } as never);
    const res = await post({ token, kind: 'session-day', debug: true });
    expect(res.status).toBe(200);
    expect(prisma.liveActivityToken.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: { athleteId: 'ath-1', token, kind: 'session-day', environment: 'sandbox' },
      }),
    );
  });

  it('keeps a session activity’s update token apart from the push-to-start ones', async () => {
    vi.mocked(authModule.getCurrentAthleteId).mockResolvedValueOnce('ath-1');
    const res = await post({ token, kind: 'session-day-update', startsAt: 1_796_000_000 });
    expect(res.status).toBe(200);
    expect(prisma.liveActivityToken.upsert).not.toHaveBeenCalled();
  });

  it('refuses a session activity’s token without its start', async () => {
    expect((await post({ token, kind: 'session-day-update' })).status).toBe(400);
  });

  it('never moves another athlete’s token', async () => {
    vi.mocked(authModule.getCurrentAthleteId).mockResolvedValueOnce('ath-1');
    vi.mocked(prisma.liveActivityToken.findUnique).mockResolvedValueOnce({
      athleteId: 'ath-2',
    } as never);
    expect((await post({ token, kind: 'race-day' })).status).toBe(409);
    expect(prisma.liveActivityToken.upsert).not.toHaveBeenCalled();
  });

  it('forgets every token of the athlete', async () => {
    vi.mocked(authModule.getCurrentAthleteId).mockResolvedValueOnce('ath-1');
    expect((await DELETE()).status).toBe(200);
    expect(prisma.liveActivityToken.deleteMany).toHaveBeenCalledWith({
      where: { athleteId: 'ath-1' },
    });
  });
});
