import { beforeEach, describe, expect, it, vi } from 'vitest';

const sendPushToAthlete = vi.fn().mockResolvedValue({ sent: 1, failed: 0, deactivated: 0 });
const rpush = vi.fn().mockResolvedValue(1);
const expire = vi.fn().mockResolvedValue(1);
const lpop = vi.fn();

vi.mock('@sharpit/server/lib/push/athlete-push', () => ({ sendPushToAthlete }));
vi.mock('@sharpit/server/lib/redis', () => ({ redis: { rpush, expire, lpop } }));
vi.mock('@sharpit/server/lib/athlete-time-zone', async (original) => ({
  ...(await original<typeof import('@sharpit/server/lib/athlete-time-zone')>()),
  athleteTimeZone: vi.fn().mockResolvedValue('Europe/Paris'),
}));

const { flushDeferredPushes, isQuietMinute, sendWhenAwake } = await import('./quiet-hours');

const payload = { aps: { alert: { title: 'T', body: 'B' } }, url: '/today' };
/** Winter in Paris is UTC+1. */
const at = (parisClock: string) => new Date(`2026-12-01T${parisClock}:00+01:00`);

describe('quiet hours', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('runs from 21:30 to 07:00', () => {
    expect(isQuietMinute(21 * 60 + 29)).toBe(false);
    expect(isQuietMinute(21 * 60 + 30)).toBe(true);
    expect(isQuietMinute(3 * 60)).toBe(true);
    expect(isQuietMinute(6 * 60 + 59)).toBe(true);
    expect(isQuietMinute(7 * 60)).toBe(false);
  });

  it('sends at once during the day, on the athlete’s clock', async () => {
    const delivery = await sendWhenAwake('a1', payload, at('21:10'));
    expect(delivery).toEqual({ sent: 1, failed: 0, deactivated: 0, deferred: false });
    expect(rpush).not.toHaveBeenCalled();
  });

  it('holds it at night, for a while only', async () => {
    const delivery = await sendWhenAwake('a1', payload, at('23:00'));
    expect(delivery.deferred).toBe(true);
    expect(sendPushToAthlete).not.toHaveBeenCalled();
    expect(rpush).toHaveBeenCalledWith('push:deferred:a1', payload);
    expect(expire).toHaveBeenCalledWith('push:deferred:a1', 2 * 24 * 3600);
  });

  it('sends what was held once the morning comes, not before', async () => {
    expect(await flushDeferredPushes('a1', at('06:30'))).toBe(0);
    expect(lpop).not.toHaveBeenCalled();

    lpop.mockResolvedValueOnce([payload, payload]);
    expect(await flushDeferredPushes('a1', at('07:30'))).toBe(2);
    expect(lpop).toHaveBeenCalledWith('push:deferred:a1', 10);
    expect(sendPushToAthlete).toHaveBeenCalledTimes(2);
  });

  it('has nothing to send when nothing was held', async () => {
    lpop.mockResolvedValueOnce(null);
    expect(await flushDeferredPushes('a1', at('08:00'))).toBe(0);
    expect(sendPushToAthlete).not.toHaveBeenCalled();
  });
});
