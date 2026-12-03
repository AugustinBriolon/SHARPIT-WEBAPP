import { describe, expect, it } from 'vitest';
import { stravaSessionLoad } from './strava-load';

describe('stravaSessionLoad', () => {
  // The athlete's Zwift ride of 2026-12-03: 75 min, 131 W weighted, FTP 170, suffer score 13.
  const ride = {
    suffer_score: 13,
    weighted_average_watts: 131,
    moving_time: 4521,
    elapsed_time: 4600,
  };

  it('scores a ride from its power against the FTP, not from the suffer score', () => {
    expect(stravaSessionLoad(ride, true, 170)).toBe(75);
  });

  it('keeps the suffer score when the ride has no power or the athlete no FTP', () => {
    expect(stravaSessionLoad({ ...ride, weighted_average_watts: undefined }, true, 170)).toBe(13);
    expect(stravaSessionLoad(ride, true, null)).toBe(13);
  });

  it('keeps the suffer score for a run, whose watts are not read against a bike FTP', () => {
    expect(stravaSessionLoad(ride, false, 170)).toBe(13);
  });

  it('has no load when Strava gives nothing', () => {
    expect(
      stravaSessionLoad(
        { suffer_score: undefined, moving_time: 1800, elapsed_time: 1800 },
        true,
        170,
      ),
    ).toBeNull();
  });
});
