import { describe, expect, it } from 'vitest';
import { HrZoneMethod } from '@prisma/client';
import {
  analyzeActivityStreams,
  effectiveHrZoneMethod,
  hrZoneMethodForDay,
  powerZoneIndex,
  resolveThresholds,
  type AthleteThresholds,
} from '@sharpit/app/lib/activity/detail/activity-analysis';

const THRESHOLDS: AthleteThresholds = {
  ftp: 280,
  maxHr: 190,
  lthr: 170,
  restingHr: 50,
  runThresholdPaceSecPerKm: 270,
  source: 'profile',
  hrZoneMethod: HrZoneMethod.LTHR,
};

describe('analyzeActivityStreams splits', () => {
  it('labels the final run split with the actual remaining distance', () => {
    const analysis = analyzeActivityStreams(
      {
        time: [0, 300, 600, 900, 1200, 1500, 1800, 2100, 2400, 2700, 3000, 3240],
        distance: [0, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000, 10800],
        heartrate: [150, 151, 152, 153, 154, 155, 156, 157, 158, 159, 160, 161],
        watts: [],
        velocity: [3.33, 3.33, 3.33, 3.33, 3.33, 3.33, 3.33, 3.33, 3.33, 3.33, 3.33, 3.33],
        altitude: [0, 1, 1, 2, 2, 3, 3, 3, 4, 4, 5, 5],
      },
      THRESHOLDS,
      { type: 'RUN', durationSec: 3240, bikeNormalizedPower: null, bikeIntensityFactor: null },
    );

    expect(analysis?.run?.splits.at(-1)?.label).toBe('10,8 km');
  });

  it('labels the final bike split with the actual remaining distance', () => {
    const analysis = analyzeActivityStreams(
      {
        time: [0, 600, 1200, 1800, 2400, 3000, 3600, 4200, 4800, 5400],
        distance: [0, 5000, 10000, 15000, 20000, 25000, 30000, 35000, 40000, 40900],
        heartrate: [140, 142, 144, 145, 146, 147, 148, 149, 150, 151],
        watts: [210, 215, 220, 225, 230, 228, 226, 224, 222, 220],
        velocity: [8.3, 8.3, 8.3, 8.3, 8.3, 8.3, 8.3, 8.3, 8.3, 2.5],
        altitude: [0, 5, 8, 12, 13, 15, 18, 19, 20, 20],
      },
      THRESHOLDS,
      { type: 'BIKE', durationSec: 5400, bikeNormalizedPower: null, bikeIntensityFactor: null },
    );

    expect(analysis?.bike?.splits.at(-1)?.label).toBe('40,9 km');
  });
});

describe('powerZoneIndex', () => {
  it('places a wattage in its zone by share of FTP', () => {
    expect(powerZoneIndex(100, 200)).toBe(0);
    expect(powerZoneIndex(130, 200)).toBe(1);
    expect(powerZoneIndex(200, 200)).toBe(3);
    expect(powerZoneIndex(400, 200)).toBe(6);
  });
});

/** The zone a steady pulse lands in, for one method over THRESHOLDS (max 190, rest 50, LTHR 170). */
function zoneOf(hr: number, hrZoneMethod: HrZoneMethod) {
  const n = 20;
  const analysis = analyzeActivityStreams(
    {
      time: Array.from({ length: n }, (_, i) => i),
      distance: [],
      heartrate: new Array(n).fill(hr),
      watts: [],
      velocity: [],
      altitude: [],
    },
    { ...THRESHOLDS, hrZoneMethod },
    { type: 'RUN', durationSec: n, bikeNormalizedPower: null, bikeIntensityFactor: null },
  );
  return {
    zone: analysis?.hr.zones.find((zone) => zone.seconds > 0)?.id,
    method: analysis?.hr.hrZoneMethod,
  };
}

/** Each zone's bounds in bpm for one method over THRESHOLDS, as `min-max`. */
function boundsOf(hrZoneMethod: HrZoneMethod) {
  const analysis = analyzeActivityStreams(
    {
      time: Array.from({ length: 20 }, (_, i) => i),
      distance: [],
      heartrate: new Array(20).fill(120),
      watts: [],
      velocity: [],
      altitude: [],
    },
    { ...THRESHOLDS, hrZoneMethod },
    { type: 'RUN', durationSec: 20, bikeNormalizedPower: null, bikeIntensityFactor: null },
  );
  return analysis?.hr.zones.map((zone) => `${zone.min}-${zone.max ?? ''}`);
}

describe('heart-rate zone bounds per method', () => {
  it('gives each zone its bounds in bpm, the last one open', () => {
    expect(boundsOf(HrZoneMethod.LTHR)).toEqual(['0-138', '138-151', '151-158', '158-170', '170-']);
    expect(boundsOf(HrZoneMethod.MAX_HR)).toEqual([
      '0-114',
      '114-133',
      '133-152',
      '152-171',
      '171-',
    ]);
    // The reserve starts at the resting pulse: 50 + 60 % of (190 − 50).
    expect(boundsOf(HrZoneMethod.HR_RESERVE)).toEqual([
      '50-134',
      '134-148',
      '148-162',
      '162-176',
      '176-',
    ]);
  });

  it('keeps the lactate-threshold bounds as they were', () => {
    expect(zoneOf(137, HrZoneMethod.LTHR).zone).toBe('z1'); // 80.6 %
    expect(zoneOf(150, HrZoneMethod.LTHR).zone).toBe('z2'); // 88.2 %
    expect(zoneOf(160, HrZoneMethod.LTHR).zone).toBe('z4'); // 94.1 %
    expect(zoneOf(170, HrZoneMethod.LTHR)).toEqual({ zone: 'z5', method: 'LTHR' });
  });

  it('bounds %HRmax zones at 60/70/80/90 % of max', () => {
    expect(zoneOf(113, HrZoneMethod.MAX_HR).zone).toBe('z1'); // 59.5 %
    expect(zoneOf(115, HrZoneMethod.MAX_HR).zone).toBe('z2'); // 60.5 %
    expect(zoneOf(150, HrZoneMethod.MAX_HR).zone).toBe('z3'); // 78.9 %
    expect(zoneOf(153, HrZoneMethod.MAX_HR).zone).toBe('z4'); // 80.5 %
    expect(zoneOf(172, HrZoneMethod.MAX_HR)).toEqual({ zone: 'z5', method: 'MAX_HR' });
  });

  it('bounds reserve zones at rest + pct × (max − rest) (Karvonen)', () => {
    expect(zoneOf(40, HrZoneMethod.HR_RESERVE).zone).toBe('z1'); // below rest
    expect(zoneOf(133, HrZoneMethod.HR_RESERVE).zone).toBe('z1'); // 59.3 %
    expect(zoneOf(135, HrZoneMethod.HR_RESERVE).zone).toBe('z2'); // 60.7 %
    expect(zoneOf(150, HrZoneMethod.HR_RESERVE).zone).toBe('z3'); // 71.4 %
    expect(zoneOf(177, HrZoneMethod.HR_RESERVE)).toEqual({ zone: 'z5', method: 'HR_RESERVE' });
  });
});

describe('effectiveHrZoneMethod', () => {
  it('falls back from the reserve to %HRmax to the lactate threshold', () => {
    const full = { maxHr: 190, restingHr: 50 };
    expect(effectiveHrZoneMethod(HrZoneMethod.HR_RESERVE, full)).toBe('HR_RESERVE');
    expect(effectiveHrZoneMethod(HrZoneMethod.HR_RESERVE, { maxHr: 190, restingHr: null })).toBe(
      'MAX_HR',
    );
    expect(effectiveHrZoneMethod(HrZoneMethod.HR_RESERVE, { maxHr: null, restingHr: 50 })).toBe(
      'LTHR',
    );
    expect(effectiveHrZoneMethod(HrZoneMethod.MAX_HR, { maxHr: null, restingHr: 50 })).toBe('LTHR');
    expect(effectiveHrZoneMethod(HrZoneMethod.LTHR, full)).toBe('LTHR');
  });

  it('never takes a session peak for the max', () => {
    const thresholds = resolveThresholds(
      {
        ftpW: null,
        maxHr: null,
        lthr: 170,
        runThresholdPaceSecPerKm: null,
        restingHr: 50,
        hrZoneMethod: HrZoneMethod.HR_RESERVE,
      },
      { heartrate: [120, 185], watts: [] },
      { type: 'RUN', durationSec: 60, bikeNormalizedPower: null, bikeIntensityFactor: null },
    );
    expect(thresholds.maxHr).toBe(185);
    expect(thresholds.hrZoneMethod).toBe('LTHR');
  });
});

describe('hrZoneMethodForDay', () => {
  const switched = {
    hrZoneMethod: HrZoneMethod.MAX_HR,
    hrZoneMethodSince: '2026-11-30',
    hrZoneMethodBefore: HrZoneMethod.HR_RESERVE,
  };

  it('reads the current method from the switch day on, the one before it earlier', () => {
    expect(hrZoneMethodForDay(switched, '2026-11-30')).toBe('MAX_HR');
    expect(hrZoneMethodForDay(switched, '2026-12-01')).toBe('MAX_HR');
    expect(hrZoneMethodForDay(switched, '2026-11-29')).toBe('HR_RESERVE');
  });

  it('applies a history-wide switch to every day, and defaults to LTHR', () => {
    expect(hrZoneMethodForDay({ ...switched, hrZoneMethodSince: null }, '2020-01-01')).toBe(
      'MAX_HR',
    );
    expect(hrZoneMethodForDay({ ...switched, hrZoneMethodBefore: null }, '2026-01-01')).toBe(
      'LTHR',
    );
    expect(hrZoneMethodForDay(null, '2026-01-01')).toBe('LTHR');
    expect(hrZoneMethodForDay(switched, null)).toBe('MAX_HR');
  });
});
