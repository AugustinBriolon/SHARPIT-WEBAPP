import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const { isWeeklyReviewSlot } = await import('./athlete-provider-sync');

describe('isWeeklyReviewSlot', () => {
  it('is Sunday evening only, once the week is done', () => {
    expect(isWeeklyReviewSlot(new Date('2026-10-04T21:00:00Z'))).toBe(true);
    expect(isWeeklyReviewSlot(new Date('2026-10-04T06:30:00Z'))).toBe(false);
    expect(isWeeklyReviewSlot(new Date('2026-10-04T12:00:00Z'))).toBe(false);
    expect(isWeeklyReviewSlot(new Date('2026-10-03T21:00:00Z'))).toBe(false);
  });

  it('reads Sunday evening on the athlete’s own clock', () => {
    // 23:30 UTC on Sunday is already Monday in Paris, still Sunday evening in New York.
    const lateSunday = new Date('2026-10-04T23:30:00Z');
    expect(isWeeklyReviewSlot(lateSunday, 'Europe/Paris')).toBe(false);
    expect(isWeeklyReviewSlot(lateSunday, 'America/New_York')).toBe(true);
    // 17:00 in Paris is not evening yet.
    expect(isWeeklyReviewSlot(new Date('2026-10-04T15:00:00Z'), 'Europe/Paris')).toBe(false);
  });
});
