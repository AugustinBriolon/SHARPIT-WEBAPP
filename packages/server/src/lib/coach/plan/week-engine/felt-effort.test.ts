import { describe, expect, it } from 'vitest';
import { effortBias, type FeltEffort } from './felt-effort';

const felt = (rpe: number[], intensity: FeltEffort['intensity'] = 'TEMPO'): FeltEffort[] =>
  rpe.map((value) => ({ type: 'BIKE', intensity, rpe: value }));

describe('how a sport’s hard sessions felt', () => {
  it('reads tempos rated under 4 as too light (the founder’s autumn)', () => {
    expect(effortBias(felt([4, 3, 4, 5, 3]), 'BIKE')).toBe('light');
  });
  it('reads thresholds rated 9 as too heavy, and the expected ones as right', () => {
    expect(effortBias(felt([9, 9, 8.5], 'THRESHOLD'), 'BIKE')).toBe('heavy');
    expect(effortBias(felt([7, 6, 8], 'THRESHOLD'), 'BIKE')).toBeNull();
  });
  it('needs three hard sessions of the sport', () => {
    expect(effortBias(felt([2, 2]), 'BIKE')).toBeNull();
    expect(effortBias(felt([2, 2, 2]), 'RUN')).toBeNull();
    expect(effortBias(felt([2, 2, 2], 'ENDURANCE'), 'BIKE')).toBeNull();
  });
});
