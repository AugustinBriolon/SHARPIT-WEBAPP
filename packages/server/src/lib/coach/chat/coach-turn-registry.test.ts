import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, unknown>();
const redis = vi.hoisted(() => ({
  set: vi.fn(),
  get: vi.fn(),
  del: vi.fn(),
}));
vi.mock('@sharpit/server/lib/redis', () => ({ redis }));

const { isTurnRunning, markTurnEnded, markTurnRunning, requestTurnStop, turnStopSignal } =
  await import('./coach-turn-registry');

describe('coach turn registry', () => {
  beforeEach(() => {
    store.clear();
    redis.set.mockImplementation(async (key: string, value: unknown) => {
      store.set(key, value);
      return 'OK';
    });
    redis.get.mockImplementation(async (key: string) => store.get(key) ?? null);
    redis.del.mockImplementation(async (key: string) => (store.delete(key) ? 1 : 0));
  });
  afterEach(() => vi.useRealTimers());

  it('says a turn runs from its start until it is saved, and clears an old stop', async () => {
    await requestTurnStop('c1');
    await markTurnRunning('c1');
    expect(await isTurnRunning('c1')).toBe(true);
    expect(store.has('coach:turn:stop:c1')).toBe(false);
    expect(redis.set).toHaveBeenCalledWith('coach:turn:running:c1', 1, { ex: 330 });

    await markTurnEnded('c1');
    expect(await isTurnRunning('c1')).toBe(false);
  });

  it('aborts on the athlete’s stop, not before', async () => {
    vi.useFakeTimers();
    const { signal, dispose } = turnStopSignal('c1', 100);
    await vi.advanceTimersByTimeAsync(300);
    expect(signal.aborted).toBe(false);

    await requestTurnStop('c1');
    await vi.advanceTimersByTimeAsync(100);
    expect(signal.aborted).toBe(true);
    dispose();
  });

  it('goes on when a read fails', async () => {
    vi.useFakeTimers();
    redis.get.mockRejectedValue(new Error('upstash down'));
    const { signal, dispose } = turnStopSignal('c1', 100);
    await vi.advanceTimersByTimeAsync(300);
    expect(signal.aborted).toBe(false);
    dispose();
  });

  it('stops looking once disposed', async () => {
    vi.useFakeTimers();
    const { dispose } = turnStopSignal('c1', 100);
    dispose();
    redis.get.mockClear();
    await vi.advanceTimersByTimeAsync(500);
    expect(redis.get).not.toHaveBeenCalled();
  });
});
