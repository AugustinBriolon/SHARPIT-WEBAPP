import { beforeEach, describe, expect, it, vi } from 'vitest';

const sent: { deviceToken: string; payload: { aps: Record<string, unknown> } }[] = [];
const store = new Map<string, number>();

vi.mock('@sharpit/db/client', () => ({ prisma: { liveActivityToken: { deleteMany: vi.fn() } } }));
vi.mock('@sharpit/server/lib/redis', () => ({
  redis: {
    zadd: vi.fn(async (_key: string, entry: { score: number; member: string }) => {
      store.set(entry.member, entry.score);
    }),
    zrange: vi.fn(async (_key: string, min: number, max: number) =>
      [...store].filter(([, score]) => score >= min && score <= max).map(([member]) => member),
    ),
    zrem: vi.fn(async (_key: string, ...members: string[]) => {
      members.forEach((member) => store.delete(member));
    }),
  },
}));
vi.mock('@sharpit/server/lib/push/apns', () => ({
  apnsConfigFor: (environment: string) => ({ environment }),
  isTokenExpiredOrInvalid: () => false,
  sendApnsNotification: vi.fn(async (args: (typeof sent)[number]) => {
    sent.push(args);
    return { success: true };
  }),
}));

const { rememberSessionDayEnd, sendLiveActivityEnds, sessionDayEnd } =
  await import('./live-activity-push');

const startsAt = new Date('2026-12-05T10:00:00.000Z');
const seconds = (date: Date) => date.getTime() / 1000;

describe('the end of « Séance du jour »', () => {
  beforeEach(() => {
    sent.length = 0;
    store.clear();
  });

  it('is an end event that leaves the lock screen at once', () => {
    const now = new Date('2026-12-05T10:05:00.000Z');
    expect(sessionDayEnd(now).aps).toEqual({
      event: 'end',
      timestamp: seconds(now),
      'content-state': {},
      'dismissal-date': seconds(now),
    });
  });

  it('waits for the session to start, then ends it once', async () => {
    await rememberSessionDayEnd('ab'.repeat(40), 'sandbox', seconds(startsAt));

    expect(await sendLiveActivityEnds(new Date('2026-12-05T09:45:00.000Z'))).toBe(0);
    expect(await sendLiveActivityEnds(new Date('2026-12-05T10:00:00.000Z'))).toBe(1);
    expect(sent[0].deviceToken).toBe('ab'.repeat(40));
    expect(sent[0].payload.aps.event).toBe('end');
    // Taken off the list: the next run sends nothing.
    expect(await sendLiveActivityEnds(new Date('2026-12-05T10:15:00.000Z'))).toBe(0);
  });
});
