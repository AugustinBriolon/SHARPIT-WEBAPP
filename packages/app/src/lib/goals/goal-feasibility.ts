import type { RaceProjection } from '@sharpit/app/lib/goals/goal-race-projection';

/**
 * Where a race's target time sits against its own projection: at or behind the projected finish
 * it is within reach, inside the optimistic half of the range a stretch, faster than the whole
 * range out of reach. The projection already carries the trend to race day.
 */
export type RaceGoalFeasibility = 'within_reach' | 'stretch' | 'out_of_reach';

type ProjectedFinish = Pick<
  RaceProjection,
  'finishSec' | 'lowSec' | 'highSec' | 'targetSec' | 'confidence'
>;

export function raceGoalFeasibility(projection: ProjectedFinish): RaceGoalFeasibility | null {
  const { targetSec, finishSec, lowSec } = projection;
  if (targetSec === null) {
    return null;
  }
  if (targetSec >= finishSec) {
    return 'within_reach';
  }
  return targetSec >= lowSec ? 'stretch' : 'out_of_reach';
}
