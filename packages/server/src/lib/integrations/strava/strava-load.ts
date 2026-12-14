import type { StravaActivity } from '@sharpit/server/lib/integrations/strava/strava';

/**
 * The training load a Strava activity is stored with: a TSS from power, or none.
 *
 * Strava's `suffer_score` (Relative Effort) is its own heart-rate scale, not a TSS: a 75-minute
 * ride at 77 % of threshold came in at 13 where its power says 75 (ADR-174). `Activity.load`
 * holds TSS only (ADR-002), as Garmin's does, so a ride with power and a known FTP is scored
 * from them (hours × IF² × 100) and anything else is stored without a load: its readers fall
 * back to the duration, and the Core scores the session from heart rate or pace (ADR-174, amended).
 */
export function stravaSessionLoad(
  strava: Pick<StravaActivity, 'weighted_average_watts' | 'moving_time' | 'elapsed_time'>,
  isRide: boolean,
  ftpW: number | null | undefined,
): number | null {
  const seconds = strava.moving_time || strava.elapsed_time || 0;
  const normalizedPower = strava.weighted_average_watts ?? 0;
  if (isRide && ftpW && ftpW > 0 && normalizedPower > 0 && seconds > 0) {
    return Math.round((seconds / 3600) * (normalizedPower / ftpW) ** 2 * 100);
  }
  return null;
}
