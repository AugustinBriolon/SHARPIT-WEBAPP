import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = vi.hoisted(() => ({ value: null as unknown, set: vi.fn(), get: vi.fn() }));
const calendar = vi.hoisted(() => ({ getUpcomingBusy: vi.fn() }));
vi.mock('@sharpit/server/lib/redis', () => ({ redis: { get: store.get, set: store.set } }));
vi.mock('@sharpit/server/lib/integrations/google/google-sync', () => calendar);

import { upcomingBusyWithin } from './busy-cache';

const BLOCK = [{ dayKey: '2026-12-21', start: '09:00', end: '10:00' }];
const NEWER = [{ dayKey: '2026-12-21', start: '14:00', end: '15:00' }];
const NOW = 1_000_000_000;

describe('upcomingBusyWithin', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    store.set.mockResolvedValue('OK');
    store.get.mockResolvedValue(null);
    calendar.getUpcomingBusy.mockResolvedValue(NEWER);
  });

  it('waits for the calendar when nothing is kept, and keeps its answer', async () => {
    expect(await upcomingBusyWithin('a', 7, 500, () => NOW)).toEqual(NEWER);
    expect(store.set).toHaveBeenCalledWith(
      'plan-busy:a',
      expect.objectContaining({ days: 7, busy: NEWER }),
      { ex: 86_400 },
    );
  });

  it('uses an answer under ten minutes old without asking', async () => {
    store.get.mockResolvedValue({ at: NOW - 60_000, days: 7, busy: BLOCK });
    expect(await upcomingBusyWithin('a', 7, 500, () => NOW)).toEqual(BLOCK);
    expect(calendar.getUpcomingBusy).not.toHaveBeenCalled();
  });

  it('gives an older answer when the calendar is slower than the budget', async () => {
    store.get.mockResolvedValue({ at: NOW - 3_600_000, days: 7, busy: BLOCK });
    calendar.getUpcomingBusy.mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve(NEWER), 200)),
    );
    expect(await upcomingBusyWithin('a', 7, 20, () => NOW)).toEqual(BLOCK);
  });

  it('takes the calendar’s answer when it comes within the budget', async () => {
    store.get.mockResolvedValue({ at: NOW - 3_600_000, days: 7, busy: BLOCK });
    expect(await upcomingBusyWithin('a', 7, 500, () => NOW)).toEqual(NEWER);
  });

  it('asks again when what is kept does not reach as far, or no budget is set', async () => {
    store.get.mockResolvedValue({ at: NOW - 1_000, days: 3, busy: BLOCK });
    expect(await upcomingBusyWithin('a', 7, 500, () => NOW)).toEqual(NEWER);
    store.get.mockResolvedValue({ at: NOW - 1_000, days: 7, busy: BLOCK });
    expect(await upcomingBusyWithin('a', 7, null, () => NOW)).toEqual(NEWER);
  });
});
