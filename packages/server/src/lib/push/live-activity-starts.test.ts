import { beforeEach, describe, expect, it, vi } from 'vitest';

const sent: { payload: { aps: { alert?: { title: string } } } }[] = [];
const store = new Map<string, unknown>();
const sessions: { date: Date; startTime: string }[] = [];

const findSessions = vi.fn(async () =>
  sessions.map((session, index) => ({
    id: `ps${index}`,
    type: 'RUN',
    intensity: 'EASY',
    title: 'Footing',
    durationMin: 45,
    isKey: false,
    endurancePrescription: null,
    brickOrder: null,
    ...session,
  })),
);
vi.mock('@sharpit/db/client', () => ({
  prisma: {
    liveActivityToken: {
      findMany: vi.fn(async () => [
        { athleteId: 'a1', kind: 'session-day', token: 't1', environment: 'production' },
      ]),
      deleteMany: vi.fn(),
    },
    plannedSession: { findMany: findSessions },
    googleAccount: { findUnique: vi.fn(async () => ({ timeZone: 'UTC' })) },
  },
}));
vi.mock('@sharpit/server/lib/redis', () => ({
  redis: {
    get: vi.fn(async (key: string) => store.get(key) ?? null),
    set: vi.fn(async (key: string, value: unknown, options?: { nx?: boolean }) => {
      if (options?.nx && store.has(key)) {
        return null;
      }
      store.set(key, value);
      return 'OK';
    }),
    del: vi.fn(async (key: string) => store.delete(key)),
  },
}));
vi.mock('@sharpit/server/lib/push/apns', () => ({
  apnsConfigFor: () => ({}),
  isTokenExpiredOrInvalid: () => false,
  sendApnsNotification: vi.fn(async (args: (typeof sent)[number]) => {
    sent.push(args);
    return { success: true };
  }),
}));

const { endLiveActivityQuiet, isQuiet, sendLiveActivityStarts } =
  await import('./live-activity-push');

const today = new Date('2026-12-15T00:00:00.000Z');
const at = (clock: string) => new Date(`2026-12-15T${clock}:00.000Z`);

describe('the live-activity starts and the sleeping database', () => {
  beforeEach(() => {
    sent.length = 0;
    store.clear();
    sessions.length = 0;
    findSessions.mockClear();
  });

  it('announces a session added late with the minutes really left', async () => {
    sessions.push({ date: today, startTime: '10:20' });
    const run = await sendLiveActivityStarts(at('10:00'));
    expect(run.sessionDay).toBe(1);
    expect(sent[0]?.payload.aps.alert?.title).toBe('🏃 Ta séance dans 20 min');
  });

  it('leaves the database asleep until the next session enters its hour', async () => {
    sessions.push({ date: today, startTime: '18:30' });
    const run = await sendLiveActivityStarts(at('16:50'));
    expect(run.quietMinutes).toBe(30);
    expect(await isQuiet(at('17:05'))).toBe(true);
    expect(await isQuiet(at('17:20'))).toBe(false);
  });

  it('sleeps through the night and wakes for an early session tomorrow', async () => {
    sessions.push({ date: new Date('2026-12-16T00:00:00.000Z'), startTime: '05:30' });
    const run = await sendLiveActivityStarts(at('23:00'));
    expect(run.quietMinutes).toBe(5 * 60 + 30);
  });

  it('wakes the next run when a device registers a token', async () => {
    await sendLiveActivityStarts(at('12:00'));
    expect(await isQuiet(at('12:10'))).toBe(true);
    await endLiveActivityQuiet();
    expect(await isQuiet(at('12:10'))).toBe(false);
  });
});
