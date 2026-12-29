import { describe, expect, it } from 'vitest';
import { estimateDayBattery, type DayBatteryInput } from '../model';

/** Asleep at 50 until seven, then a desk day at 70, with what `at` puts over some hours. */
function day(
  at: Record<number, number> = {},
  over: Partial<DayBatteryInput> = {},
): DayBatteryInput {
  const bpm = Array.from({ length: 144 }, (_, slot) => {
    const hour = Math.floor(slot / 6);
    return at[hour] ?? (hour < 7 ? 50 : 70);
  });
  return { bpm, battery: [], restingHr: 48, bedtimeMin: 1380, wakeMin: 420, ...over };
}
const last = (days: DayBatteryInput[]) => estimateDayBattery(days, 190);

describe('estimateDayBattery', () => {
  it('fills over the night and empties over the day', () => {
    const levels = last([day()]);
    expect(levels).toHaveLength(144);
    expect(Math.max(...levels.map((v) => v ?? 0))).toBe(levels[41]);
    expect(levels[41]).toBeGreaterThan(75);
    expect(levels[135]).toBeLessThan(levels[41]! - 35);
  });

  it('spends far more on an hour of hard running than on an hour at a desk', () => {
    const [run, desk] = [last([day({ 18: 160 })]), last([day()])];
    expect(desk[120]! - run[120]!).toBeGreaterThan(10);
  });

  it('gives less after a night the heart stayed high', () => {
    const tense = last([day({ 1: 66, 2: 66, 3: 66 })]);
    expect(tense[41]).toBeLessThan(last([day()])[41]!);
  });

  it('starts from the level the watch gave the evening before', () => {
    const watched = (level: number) => day({}, { battery: [0, level, 0] });
    expect(last([watched(60), day()])[0]).toBeGreaterThan(last([watched(10), day()])[0]!);
  });

  it('charges on a night the watch has not told yet, and stops at the last heart read', () => {
    const morning = day({}, { bedtimeMin: null, wakeMin: null });
    const bpm = morning.bpm.map((value, slot) => (slot < 48 ? value : 0));
    const levels = last([{ ...morning, bpm }]);
    expect(levels[41]).toBeGreaterThan(75);
    expect(levels[47]).not.toBeNull();
    expect(levels[48]).toBeNull();
  });

  it('says nothing without a heart, or without any resting rate', () => {
    expect(last([day({}, { bpm: Array(144).fill(0) })])).toEqual([]);
    expect(last([day({}, { restingHr: null })])).toEqual([]);
    expect(last([])).toEqual([]);
  });
});
