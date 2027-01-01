import { describe, expect, it } from 'vitest';
import { dayMeasures, type DayMeasureRow } from './day-measures';

const DAY = '2026-12-31';
const dayBefore = (count: number) =>
  new Date(Date.parse(`${DAY}T00:00:00Z`) - count * 86_400_000).toISOString().slice(0, 10);
const row = (over: Partial<DayMeasureRow> = {}): DayMeasureRow => ({
  hrv: 70,
  restingHr: 48,
  sleepMinutes: 450,
  stress: 30,
  totalSteps: 7000,
  ...over,
});
const rows = (today: Partial<DayMeasureRow> = {}) =>
  new Map(Array.from({ length: 91 }, (_, index) => [dayBefore(index), row(index ? {} : today)]));
const measure = (read: ReturnType<typeof dayMeasures>, key: string) =>
  read.find((entry) => entry.key === key);

describe('dayMeasures', () => {
  it('gives a month of each, ending on the day, with the day in the middle', () => {
    const steps = measure(dayMeasures(DAY, rows({ totalSteps: 13_347 })), 'steps')!;
    expect(steps.values).toHaveLength(31);
    expect(steps.values.at(-1)).toBe(13_347);
    expect(steps.usual).toEqual({ low: 7000, high: 7000, middle: 7000 });
  });

  it('leaves the running day out of what is usual for what a day adds up, not for its night', () => {
    const few = new Map([...rows({ totalSteps: 200, hrv: 40 })].slice(0, 14));
    const read = dayMeasures(DAY, few, false);
    expect(measure(read, 'steps')!.usual).toBeNull();
    expect(measure(read, 'hrv')!.usual).not.toBeNull();
    expect(measure(read, 'steps')!.values.at(-1)).toBe(200);
  });

  it('says nothing of a measure never taken', () => {
    const silent = new Map([...rows()].map(([day, one]) => [day, { ...one, stress: null }]));
    expect(measure(dayMeasures(DAY, silent), 'stress')).toBeUndefined();
  });
});
