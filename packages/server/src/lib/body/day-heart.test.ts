import { beforeEach, describe, expect, it, vi } from 'vitest';

const upsert = vi.fn();
const findUnique = vi.fn();
const loadResolvedSourcePrefs = vi.fn();
const findHearts = vi.fn();
const findHealths = vi.fn();
vi.mock('@sharpit/db/client', () => ({
  prisma: {
    dayHeart: { upsert, findUnique, findMany: findHearts },
    dailyHealth: { findMany: findHealths },
    athleteProfile: { findUnique: vi.fn().mockResolvedValue({ maxHr: 190 }) },
  },
}));
vi.mock('@sharpit/server/lib/integrations/source-prefs-store', () => ({
  loadResolvedSourcePrefs,
}));

const {
  dayBatteryFromSamples,
  dayHeartFromSamples,
  loadDayBatteryPeak,
  loadDayCurves,
  writeGarminDayBattery,
  writeGarminDayHeart,
} = await import('./day-heart');
const prefs = (enabled: string[]) => ({
  classes: { wearable_health: { enabled, primary: enabled[0] ?? null } },
});

describe('dayHeartFromSamples', () => {
  it('means the samples by ten minutes of the day, 0 where there is none', () => {
    const bpm = dayHeartFromSamples({
      '15': 50,
      '30': 54,
      '30600': 106,
      '30615': 116,
      '99999': 80,
    });
    expect(bpm).toHaveLength(144);
    expect(bpm?.[0]).toBe(52);
    expect(bpm?.[51]).toBe(111);
    expect(bpm?.[1]).toBe(0);
  });

  it('is nothing without a usable sample', () => {
    expect(dayHeartFromSamples(undefined)).toBeNull();
    expect(dayHeartFromSamples({})).toBeNull();
    expect(dayHeartFromSamples({ '15': 0, '30': 255, x: 60 })).toBeNull();
  });
});

describe('writeGarminDayHeart', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('keeps the day as last pushed', async () => {
    loadResolvedSourcePrefs.mockResolvedValue(prefs(['garmin']));
    await writeGarminDayHeart('a', '2026-12-24', { '15': 60 });
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { athleteId_date: { athleteId: 'a', date: new Date('2026-12-24T00:00:00.000Z') } },
      }),
    );
  });

  it('writes nothing once Garmin is off as a health source, nor without samples', async () => {
    loadResolvedSourcePrefs.mockResolvedValue(prefs(['apple-health']));
    await writeGarminDayHeart('a', '2026-12-24', { '15': 60 });
    loadResolvedSourcePrefs.mockResolvedValue(prefs(['garmin']));
    await writeGarminDayHeart('a', '2026-12-24', undefined);
    expect(upsert).not.toHaveBeenCalled();
  });
});

describe('the Body Battery beside the heart', () => {
  it('means its levels by ten minutes, and drops what is no level', () => {
    const battery = dayBatteryFromSamples({ '0': 54, '180': 56, '600': -1, '1200': 101 });
    expect(battery?.slice(0, 3)).toEqual([55, 0, 0]);
    expect(dayBatteryFromSamples({ '0': -2 })).toBeNull();
  });

  it('writes its own column, leaving the heart of the day as it is', async () => {
    upsert.mockClear();
    loadResolvedSourcePrefs.mockResolvedValue(prefs(['garmin']));
    await writeGarminDayBattery('a', '2026-12-24', { '0': 60 });
    const [[{ update }]] = upsert.mock.calls;
    expect(Object.keys(update)).toEqual(['battery']);
  });

  it('peaks at the most the day held, null without a curve', async () => {
    findUnique.mockResolvedValueOnce({ bpm: [], battery: [40, 0, 88, 21] });
    expect(await loadDayBatteryPeak('a', '2026-12-24')).toBe(88);
    findUnique.mockResolvedValueOnce(null);
    expect(await loadDayBatteryPeak('a', '2026-12-24')).toBeNull();
  });
});

describe('loadDayCurves', () => {
  const date = new Date('2026-12-24T00:00:00.000Z');

  it('serves what the watch measured, silences as null', async () => {
    findUnique.mockResolvedValueOnce({ bpm: [54, 0, 106], battery: [0, 80] });
    expect(await loadDayCurves('a', '2026-12-24')).toEqual({
      bpm: [54, null, 106],
      battery: [null, 80],
      batterySource: 'garmin',
    });
  });

  it('reads the battery from the heart when the watch sent none', async () => {
    const bpm = Array(144).fill(50);
    findUnique.mockResolvedValueOnce({ bpm, battery: [] });
    findHearts.mockResolvedValueOnce([{ date, bpm, battery: [] }]);
    findHealths.mockResolvedValueOnce([
      { date, restingHr: 48, sleepBedtimeMin: 1380, sleepWakeMin: 420 },
    ]);
    const curves = await loadDayCurves('a', '2026-12-24');
    expect(curves.batterySource).toBe('sharpit');
    expect(curves.battery).toHaveLength(144);
  });

  it('keeps the heart when the battery cannot be read, and is empty on an unknown day', async () => {
    findUnique.mockResolvedValueOnce({ bpm: [54], battery: [] });
    findHearts.mockRejectedValueOnce(new Error('down'));
    findHealths.mockResolvedValueOnce([]);
    expect(await loadDayCurves('a', '2026-12-24')).toEqual({
      bpm: [54],
      battery: [],
      batterySource: null,
    });
    findUnique.mockResolvedValueOnce(null);
    expect(await loadDayCurves('a', '2026-12-23')).toEqual({
      bpm: [],
      battery: [],
      batterySource: null,
    });
  });
});
