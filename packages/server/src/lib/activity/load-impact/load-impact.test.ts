import { describe, expect, it } from 'vitest';
import { computeLoadImpact, loadImpactBand } from './load-impact';

const points = [
  { date: '2026-11-26', ctl: 48 },
  { date: '2026-11-27', ctl: 50 },
  { date: '2026-11-28', ctl: 52 },
];

describe('computeLoadImpact', () => {
  it('reads the session against the usual load of its eve', () => {
    expect(computeLoadImpact(70, points, '2026-11-28')).toEqual({
      ratio: 1.4,
      ctl: 50,
      band: 'HIGH',
    });
  });

  it('says nothing without a load or a history', () => {
    expect(computeLoadImpact(null, points, '2026-11-28')).toBeNull();
    expect(computeLoadImpact(70, [{ date: '2026-11-27', ctl: 2 }], '2026-11-28')).toBeNull();
    expect(computeLoadImpact(70, points, '2026-11-26')).toBeNull();
  });

  it('bands the ratio', () => {
    expect(loadImpactBand(0.5)).toBe('LIGHT');
    expect(loadImpactBand(1)).toBe('MODERATE');
    expect(loadImpactBand(1.6)).toBe('HIGH');
    expect(loadImpactBand(2.4)).toBe('VERY_HIGH');
  });
});
