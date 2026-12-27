import { describe, expect, it } from 'vitest';
import { isShortOfSleep, roughnessOf, startsFor, usualStarts } from './week-conditions';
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

const starts = (type: string, ...dates: Date[]) => dates.map((date) => ({ type, date }));

describe('the hours the athlete usually trains', () => {
  // Monday 2 to Thursday 12 November: rides at noon, swims in the evening; one Saturday run.
  const usual = usualStarts([
    ...starts('BIKE', at(2, 12, 10), at(4, 12), at(9, 12, 45), at(11, 12, 5)),
    ...starts('SWIM', at(3, 18, 10), at(5, 17, 50), at(10, 18), at(12, 18, 5)),
    ...starts('RUN', at(7, 10)),
  ]);

  it('are read sport by sport, and say nothing from too few outings', () => {
    expect(startsFor(usual.weekday, 'BIKE')).toHaveLength(4);
    expect(startsFor(usual.weekday, 'RUN')).toHaveLength(8);
    expect(startsFor(usual.weekend, 'RUN')).toEqual([]);
  });

  it('keep noon and evening apart, each sport at its own', () => {
    const day = [
      { start: 720, end: 840 },
      { start: 1050, end: 1200 },
    ];
    expect(startTimeFor(day, 60, false, null, startsFor(usual.weekday, 'BIKE'))).toBe('12:00');
    expect(startTimeFor(day, 60, false, null, startsFor(usual.weekday, 'SWIM'))).toBe('18:00');
  });

  it('never leave the free stretches, nor push a hard session into the evening', () => {
    const day = [
      { start: 420, end: 540 },
      { start: 1050, end: 1200 },
    ];
    expect(startTimeFor(day, 60, false, null)).toBe('07:00');
    expect(startTimeFor(day, 60, false, null, [720, 730, 740])).toBe('07:00');
    expect(startTimeFor(day, 60, true, 1260, [1130, 1135, 1140])).toBe('18:00');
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
