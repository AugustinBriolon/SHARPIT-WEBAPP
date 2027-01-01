import { describe, expect, it } from 'vitest';
import {
  easyEffort,
  estimatedMaxHr,
  formatPace,
  formatRaceTime,
  parseDuration,
  plausibleRace,
  predictRaces,
  inRange,
  hrZones,
  LIMITS,
  pacesFromVma,
  vmaPaceTable,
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

describe('the VMA reference table', () => {
  it('lists VMA 10 to 22 with every intensity as a slow–fast pace range', () => {
    const table = vmaPaceTable();
    expect(table.map(({ vma }) => vma)).toEqual([
      10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22,
    ]);
    const sixteen = table.find(({ vma }) => vma === 16);
    expect(sixteen?.paces).toHaveLength(6);
    expect(sixteen?.paces[1]).toBe('5:00–4:41');
  });
});

describe('the VMA track splits', () => {
  it('times each repetition at both ends of the intensity', () => {
    const rows = pacesFromVma(16);
    expect(rows.find((row) => row.name === 'Allure 5 km')?.splits[0]).toEqual({
      metres: 400,
      time: ['1:40', '1:35'],
    });
    expect(rows.at(-1)?.splits[0]).toEqual({ metres: 200, time: ['0:47', '0:43'] });
    expect(rows[0].splits).toEqual([]);
  });
});

describe('the heart-rate zones calculator', () => {
  const inputs = { maxHr: 180, restingHr: 60, lthr: 170 };

  it('estimates max HR with Tanaka', () => {
    expect(estimatedMaxHr(40)).toBe(180);
  });

  it('builds Karvonen zones from rest, as ACSM computes the reserve', () => {
    expect(hrZones('reserve', inputs).map((zone) => zone.bpm)).toEqual([
      [60, 132],
      [132, 144],
      [144, 156],
      [156, 168],
      [168, 180],
    ]);
  });

  it('builds %max zones open below Z1', () => {
    const zones = hrZones('max', { ...inputs, maxHr: 190 });
    expect(zones[0].bpm).toEqual([null, 114]);
    expect(zones[3].bpm).toEqual([152, 171]);
    expect(zones[4].bpm).toEqual([171, 190]);
  });

  it('builds threshold zones on the app bounds, open above without a max HR', () => {
    const zones = hrZones('threshold', { ...inputs, maxHr: Number.NaN });
    expect(zones.map((zone) => zone.bpm)).toEqual([
      [null, 138],
      [138, 151],
      [151, 158],
      [158, 170],
      [170, null],
    ]);
    expect(zones.map((zone) => zone.name)).toEqual([
      'Récupération',
      'Endurance',
      'Tempo',
      'Seuil',
      'VO2max+',
    ]);
  });

  it('refuses inputs no one can have', () => {
    expect(inRange(16, LIMITS.vma)).toBe(true);
    expect(inRange(40, LIMITS.vma)).toBe(false);
    expect(inRange(Number.NaN, LIMITS.age)).toBe(false);
  });
});

describe('the race time predictor', () => {
  it('reads « 45:00 » and « 1:45:00 », and refuses the rest', () => {
    expect(parseDuration('45:00')).toBe(2700);
    expect(parseDuration('1:45:00')).toBe(6300);
    expect(parseDuration('45')).toBeNaN();
    expect(parseDuration('45:75')).toBeNaN();
  });

  it('projects a 45-minute 10 km with Riegel, as worked by hand', () => {
    const races = predictRaces(10000, 2700);
    expect(races.map((race) => formatRaceTime(race.seconds))).toEqual([
      '21:35',
      '45:00',
      '1:39:17',
      '3:27:01',
    ]);
    expect(races.map((race) => race.confidence)).toEqual(['medium', 'high', 'medium', 'low']);
  });

  it('refuses a time no runner runs', () => {
    expect(plausibleRace(10000, 2700)).toBe(true);
    expect(plausibleRace(10000, 600)).toBe(false);
    expect(plausibleRace(42195, 30 * 3600)).toBe(false);
  });
});

describe('the easy effort', () => {
  it('gives the pace from VMA and the heart rate from the maximum', () => {
    expect(easyEffort({ vma: 15, maxHr: 190 })).toEqual({
      pace: '6:40 à 5:43 /km',
      heartRate: '124 à 143 bpm',
    });
  });

  it('answers each part alone, and nothing without an input', () => {
    expect(easyEffort({ vma: 15, maxHr: null }).heartRate).toBeNull();
    expect(easyEffort({ vma: null, maxHr: 180 })).toEqual({
      pace: null,
      heartRate: '117 à 135 bpm',
    });
  });
});
