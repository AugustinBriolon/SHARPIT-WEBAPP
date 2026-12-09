import { describe, expect, it } from 'vitest';
import {
  estimatedMaxHr,
  formatPace,
  inRange,
  karvonenZones,
  LIMITS,
  pacesFromVma,
  vmaFromSixMinutes,
} from './training-calculators';

describe('the VMA calculator', () => {
  it('reads a 6-minute test as metres over 100', () => {
    expect(vmaFromSixMinutes(1650)).toBe(16.5);
  });

  it('turns VMA 16 into the classic paces', () => {
    const rows = pacesFromVma(16);
    const marathon = rows.find((row) => row.name === 'Allure marathon');
    expect(marathon?.kmh).toEqual([12, 12.8]);
    expect(marathon?.pace).toEqual(['5:00 /km', '4:41 /km']);
    expect(rows.at(-1)?.pace[0]).toBe('3:57 /km');
  });

  it('rounds a pace to the second, never showing 60', () => {
    expect(formatPace(299.6)).toBe('5:00 /km');
    expect(formatPace(359.4)).toBe('5:59 /km');
  });
});

describe('the heart-rate zones calculator', () => {
  it('estimates max HR with Tanaka and builds Karvonen zones', () => {
    expect(estimatedMaxHr(40)).toBe(180);
    const zones = karvonenZones(180, 50);
    expect(zones[1].bpm).toEqual([128, 141]);
    expect(zones.at(-1)?.bpm).toEqual([167, 180]);
  });

  it('refuses inputs no one can have', () => {
    expect(inRange(16, LIMITS.vma)).toBe(true);
    expect(inRange(40, LIMITS.vma)).toBe(false);
    expect(inRange(Number.NaN, LIMITS.age)).toBe(false);
  });
});
