import { describe, expect, it } from 'vitest';
import { applyPhysicalHealthSafetyOverride } from '../arbitration';
import type { PhysicalHealthState } from '../../inference/physical-health/types';

const health = (
  aggregateTrainingCapacity: PhysicalHealthState['aggregateTrainingCapacity'],
  trainingBlockedByCondition = false,
) => ({ aggregateTrainingCapacity, trainingBlockedByCondition }) as PhysicalHealthState;

describe('what a sore zone leaves of a hard day (ADR-225)', () => {
  it.each([
    ['FULL', 'TRAIN_HARD'],
    ['REDUCED', 'TRAIN_SMART'],
    ['LIMITED', 'TRAIN_EASY'],
    ['UNABLE', 'RECOVER'],
  ] as const)('%s → %s', (capacity, verdict) => {
    expect(applyPhysicalHealthSafetyOverride('TRAIN_HARD', health(capacity)).verdict).toBe(verdict);
  });

  it('never raises a day already easier', () => {
    expect(applyPhysicalHealthSafetyOverride('TRAIN_EASY', health('REDUCED')).verdict).toBe(
      'TRAIN_EASY',
    );
  });

  it('stops the day on a blocking zone', () => {
    expect(applyPhysicalHealthSafetyOverride('TRAIN_HARD', health('LIMITED', true)).verdict).toBe(
      'RECOVER',
    );
  });
});
