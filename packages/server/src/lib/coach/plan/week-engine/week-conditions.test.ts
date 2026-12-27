import { describe, expect, it } from 'vitest';
import { isShortOfSleep, roughnessOf, usualStart } from './week-conditions';
import { startTimeFor } from './week-preferences';

const at = (day: number, hour: number, minute = 0) =>
  new Date(Date.UTC(2026, 10, day, hour, minute));
const calm = {
  maxPrecipitationMm: 0,
  minTemperatureC: 10,
  maxWindMps: 4,
  maxTemperatureC: 18,
  totalPrecipitationMm: 0,
  maxPrecipitationProbabilityPct: 0,
};

describe('the hour the athlete usually trains', () => {
  it('is read on its own for the week and for the weekend', () => {
    // Monday 2 to Friday 6 November at noon or so; one Saturday says nothing.
    const outings = [at(2, 12), at(3, 12, 15), at(4, 12, 30), at(5, 18), at(6, 12), at(7, 8)];
    expect(usualStart(outings)).toEqual({ weekday: 12 * 60 + 15, weekend: null });
  });

  it('is unknown when the starts are all over the day', () => {
    expect(usualStart([at(2, 6), at(3, 10), at(4, 14), at(5, 18), at(6, 21)]).weekday).toBeNull();
  });

  it('chooses the stretch and the start in it, never outside', () => {
    const day = [
      { start: 420, end: 540 },
      { start: 720, end: 840 },
      { start: 1050, end: 1200 },
    ];
    expect(startTimeFor(day, 60, false, null)).toBe('07:00');
    expect(startTimeFor(day, 60, false, null, 750)).toBe('12:30');
    expect(startTimeFor(day, 60, false, null, 830)).toBe('13:00');
    // A hard session still ends two hours before bed.
    expect(startTimeFor(day, 60, true, 1260, 1190)).toBe('18:00');
  });
});

describe('the nights before the week', () => {
  it('weigh when most are short, not for one bad night nor for too few known', () => {
    expect(isShortOfSleep([340, 350, 330, 420, 355])).toBe(true);
    expect(isShortOfSleep([240, 450, 460, 440, 430])).toBe(false);
    expect(isShortOfSleep([300, 300, null, null])).toBe(false);
  });
});

describe('the sky', () => {
  it('is nothing on a mild day, and weighs more on two wheels', () => {
    expect(roughnessOf(calm)).toEqual({ run: 0, bike: 0 });
    const wet = roughnessOf({ ...calm, totalPrecipitationMm: 20 });
    expect(wet.bike).toBe(1);
    expect(wet.run).toBeLessThan(1);
    expect(roughnessOf({ ...calm, minTemperatureC: -4 }).bike).toBe(1);
    expect(roughnessOf({ ...calm, maxTemperatureC: 36 })).toEqual({ run: 1, bike: 1 });
  });
});
