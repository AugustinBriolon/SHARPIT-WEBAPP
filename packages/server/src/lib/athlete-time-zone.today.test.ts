import { describe, expect, it } from 'vitest';
import { todayStartIn } from './athlete-time-zone';

describe('todayStartIn', () => {
  it('is the day the athlete lives, one minute past midnight in Paris', () => {
    // 2026-12-27 00:01 in Paris: an adjustment asked then moved the key session to the 26th.
    const now = new Date('2026-12-26T23:01:24Z');
    expect(todayStartIn('Europe/Paris', now)).toEqual(new Date('2026-12-27T00:00:00'));
    expect(todayStartIn('America/New_York', now)).toEqual(new Date('2026-12-26T00:00:00'));
  });
});
