import { beforeEach, describe, expect, it, vi } from 'vitest';

const upsert = vi.fn();
const findUnique = vi.fn();
const loadResolvedSourcePrefs = vi.fn();
vi.mock('@sharpit/db/client', () => ({ prisma: { dayHeart: { upsert, findUnique } } }));
vi.mock('@sharpit/server/lib/integrations/source-prefs-store', () => ({
  loadResolvedSourcePrefs,
}));

const { dayHeartFromSamples, loadDayHeart, writeGarminDayHeart } = await import('./day-heart');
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

describe('loadDayHeart', () => {
  it('reads silences as null and an unknown day as empty', async () => {
    findUnique.mockResolvedValueOnce({ bpm: [54, 0, 106] }).mockResolvedValueOnce(null);
    expect(await loadDayHeart('a', '2026-12-24')).toEqual([54, null, 106]);
    expect(await loadDayHeart('a', '2026-12-23')).toEqual([]);
  });
});
