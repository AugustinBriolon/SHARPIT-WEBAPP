import type { StravaActivity } from '@sharpit/server/lib/integrations/strava/strava';

/**
 * The training load a Strava activity is stored with.
 *
 * Strava's `suffer_score` (Relative Effort) is its own heart-rate scale, not a TSS: a 75-minute
 * ride at 77 % of threshold came in at 13 where its power says 75. Stored as the load, it made
 * every indoor ride read as rest — muscle freshness, weekly load and the plan's checks all read
 * that column. A ride with power and a known FTP is therefore scored from them
 * (hours × IF² × 100); anything else keeps Strava's score, the only figure there is.
 */
export function stravaSessionLoad(
  strava: Pick<
    StravaActivity,
    'suffer_score' | 'weighted_average_watts' | 'moving_time' | 'elapsed_time'
  >,
  isRide: boolean,
  ftpW: number | null | undefined,
): number | null {
  const seconds = strava.moving_time || strava.elapsed_time || 0;
  const normalizedPower = strava.weighted_average_watts ?? 0;
  if (isRide && ftpW && ftpW > 0 && normalizedPower > 0 && seconds > 0) {
    return Math.round((seconds / 3600) * (normalizedPower / ftpW) ** 2 * 100);
  }
  return strava.suffer_score ?? null;
}
