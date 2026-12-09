import { describe, expect, it } from 'vitest';
import { raceMilestones } from './race-calendar';

describe('race milestones', () => {
  it('counts whole weeks back from race day', () => {
    expect(raceMilestones('2027-09-12', 30)).toEqual({
      start: '2027-02-14',
      lastLongSession: '2027-08-22',
      taper: '2027-08-29',
    });
  });

  it('crosses a daylight-saving change without drifting a day', () => {
    expect(raceMilestones('2027-04-04', 16).start).toBe('2026-12-13');
  });
});
