import { describe, expect, it } from 'vitest';
import { raceDemandsFor, taperWeeksFor } from './race-demands';

describe('raceDemandsFor', () => {
  it('knows what a full-distance triathlon asks', () => {
    expect(raceDemandsFor('Triathlon XXL')).toEqual({
      peakWeeklyHours: 13,
      longRideHours: 5,
      longRunHours: 2.5,
    });
    expect(raceDemandsFor('triathlon xxl · 3800 m D+')).not.toBeNull();
    expect(raceDemandsFor('Ironman')).not.toBeNull();
  });

  it('tells the shorter formats apart', () => {
    expect(raceDemandsFor('Triathlon L')?.longRideHours).toBe(3.5);
    expect(raceDemandsFor('Ironman 70.3')).toEqual(raceDemandsFor('Triathlon L'));
    expect(raceDemandsFor('Triathlon M')?.peakWeeklyHours).toBe(8);
    expect(raceDemandsFor('Marathon')).toMatchObject({ longRideHours: null, longRunHours: 2.5 });
    expect(raceDemandsFor('Semi-marathon')?.longRunHours).toBe(1.75);
  });

  it('answers nothing for a format it has no sourced figure for', () => {
    for (const format of ['Triathlon XL', 'Triathlon S', '10 km', 'Trail · 42 km', '', null]) {
      expect(raceDemandsFor(format)).toBeNull();
    }
  });
});

describe('taperWeeksFor', () => {
  it('rests longer for a longer race', () => {
    expect(['10 km', 'Triathlon S'].map(taperWeeksFor)).toEqual([1, 1]);
    expect(['Semi-marathon', 'Triathlon M'].map(taperWeeksFor)).toEqual([2, 2]);
    expect(['Marathon', 'Triathlon L', 'Triathlon XXL', null].map(taperWeeksFor)).toEqual([
      3, 3, 3, 3,
    ]);
  });
});
