import { emptySourcePrefs } from '@sharpit/app/lib/integrations/source-prefs';
import type { PlannedSession } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** A session deleted while the sync runs (a week regenerated, an adjustment applied). */

const google = {
  createEvent: vi.fn(),
  deleteEvent: vi.fn(),
  listEvents: vi.fn(),
  updateEvent: vi.fn(),
  getFreeBusy: vi.fn(),
};
const loadResolvedSourcePrefs = vi.fn();

vi.mock('@sharpit/db/client', () => ({
  prisma: {
    googleAccount: { findUnique: vi.fn(), update: vi.fn() },
    plannedSession: { findMany: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  },
}));

vi.mock('@sharpit/server/lib/integrations/google/google', () => ({
  GoogleOAuthError: class GoogleOAuthError extends Error {},
  refreshAccessToken: vi.fn(),
  listCalendars: vi.fn(),
  createEvent: (...args: unknown[]) => google.createEvent(...args),
  deleteEvent: (...args: unknown[]) => google.deleteEvent(...args),
  listEvents: (...args: unknown[]) => google.listEvents(...args),
  updateEvent: (...args: unknown[]) => google.updateEvent(...args),
  getFreeBusy: (...args: unknown[]) => google.getFreeBusy(...args),
}));

vi.mock('@sharpit/server/lib/integrations/source-prefs-store', () => ({
  loadResolvedSourcePrefs: (...args: unknown[]) => loadResolvedSourcePrefs(...args),
}));

const session = {
  id: 'gone-1',
  athleteId: 'ath-1',
  date: new Date('2026-12-22T12:00:00Z'),
  startTime: '07:00',
  durationMin: 40,
  type: 'STRENGTH',
  title: 'Renfo',
  googleEventId: 'evt-1',
} as unknown as PlannedSession;

describe('Google sync with a session deleted meanwhile', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    process.env.SECRET_ENCRYPTION_KEY = 'google-gone-test';
    const { prisma } = await import('@sharpit/db/client');
    const { encryptSecret } = await import('@sharpit/server/lib/secret-box');
    const prefs = emptySourcePrefs();
    prefs.classes.calendar = { primary: 'google', enabled: ['google'] };
    loadResolvedSourcePrefs.mockResolvedValue(prefs);
    vi.mocked(prisma.googleAccount.findUnique).mockResolvedValue({
      athleteId: 'ath-1',
      targetCalendarId: 'cal-1',
      timeZone: 'Europe/Paris',
      accessTokenEnc: encryptSecret('access'),
      refreshTokenEnc: encryptSecret('refresh'),
      expiresAt: new Date(Date.now() + 3600_000),
      lastSyncAt: null,
    } as never);
    vi.mocked(prisma.plannedSession.updateMany).mockResolvedValue({ count: 0 });
    google.getFreeBusy.mockResolvedValue([]);
  });

  it('skips a moved event whose session is gone instead of failing the sync', async () => {
    const { prisma } = await import('@sharpit/db/client');
    const { syncFromGoogle } = await import('@sharpit/server/lib/integrations/google/google-sync');
    vi.mocked(prisma.plannedSession.findMany)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([session]);
    google.listEvents.mockResolvedValue([
      { id: 'evt-1', status: 'confirmed', start: { dateTime: '2026-12-23T18:00:00+01:00' } },
    ]);

    await expect(syncFromGoogle('ath-1')).resolves.toEqual({ pushed: 0, updated: 0, unlinked: 0 });
    expect(prisma.plannedSession.update).not.toHaveBeenCalled();
  });

  it('removes the event it just created when its session is gone', async () => {
    const { pushSessionToGoogle } =
      await import('@sharpit/server/lib/integrations/google/google-sync');
    google.createEvent.mockResolvedValue({ id: 'evt-new' });
    google.deleteEvent.mockResolvedValue(undefined);

    const result = await pushSessionToGoogle({ ...session, googleEventId: null });

    expect(result).toEqual({ synced: false, reason: 'session_gone' });
    expect(google.deleteEvent).toHaveBeenCalledWith(expect.anything(), 'cal-1', 'evt-new');
  });
});
