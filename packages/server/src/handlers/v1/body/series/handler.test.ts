import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@sharpit/server/lib/auth/current-athlete', () => ({
  getCurrentAthleteId: vi.fn().mockResolvedValue('athlete-1'),
}));
const loadBodySeriesInputs = vi.fn();
vi.mock('@sharpit/server/lib/body/body-v1-data', () => ({ loadBodySeriesInputs }));

const request = (query: string) =>
  new NextRequest(`https://sharpit.app/api/v1/body/series${query}`);

describe('GET /api/v1/body/series', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    loadBodySeriesInputs.mockResolvedValue({
      composition: [],
      daily: [],
      dailySource: 'garmin',
      profile: null,
      snapshots: [],
    });
  });

  it('rejects an unknown metric', async () => {
    const { GET } = await import('./handler');
    expect((await GET(request('?metric=mood'))).status).toBe(400);
  });

  it('rejects an unknown range', async () => {
    const { GET } = await import('./handler');
    expect((await GET(request('?metric=weight&range=2w'))).status).toBe(400);
  });

  it('serves the nights a day holds, and skips the days without one', async () => {
    loadBodySeriesInputs.mockResolvedValue({
      composition: [],
      daily: [
        { date: new Date('2026-12-23'), sleepMinutes: 431 },
        { date: new Date('2026-12-22'), sleepMinutes: null },
        { date: new Date('2026-12-21'), sleepMinutes: 396 },
      ],
      dailySource: 'garmin',
      profile: null,
      snapshots: [],
    });
    const { GET } = await import('./handler');
    const response = await GET(request('?metric=sleepMin&range=90d'));
    expect(await response.json()).toMatchObject({
      metric: 'sleepMin',
      unit: 'min',
      points: [
        { date: '2026-12-21', value: 396 },
        { date: '2026-12-23', value: 431 },
      ],
    });
  });

  it('puts an evening bedtime under zero, so the curve does not jump at midnight', async () => {
    loadBodySeriesInputs.mockResolvedValue({
      composition: [],
      daily: [
        { date: new Date('2026-12-23'), sleepBedtimeMin: 1433 },
        { date: new Date('2026-12-22'), sleepBedtimeMin: 80 },
      ],
      dailySource: 'garmin',
      profile: null,
      snapshots: [],
    });
    const { GET } = await import('./handler');
    const response = await GET(request('?metric=sleepBedtimeMin&range=90d'));
    expect(await response.json()).toMatchObject({
      points: [
        { date: '2026-12-22', value: 80 },
        { date: '2026-12-23', value: -7 },
      ],
    });
  });

  it("serves SharpIt's own scores of each day, over as long as they were kept", async () => {
    loadBodySeriesInputs.mockResolvedValue({
      composition: [],
      daily: [
        { date: new Date('2026-12-23'), readiness: 78, strain: 8.94 },
        { date: new Date('2026-12-22'), readiness: null, strain: 3 },
      ],
      dailySource: 'garmin',
      profile: null,
      snapshots: [],
    });
    const { GET } = await import('./handler');
    const readiness = await (await GET(request('?metric=readiness&range=1y'))).json();
    expect(readiness).toMatchObject({ points: [{ date: '2026-12-23', value: 78 }] });
    const strain = await (await GET(request('?metric=strain&range=1y'))).json();
    expect(strain.points).toEqual([
      { date: '2026-12-22', value: 3 },
      { date: '2026-12-23', value: 8.9 },
    ]);
  });

  it('loads the requested range and returns the v1 series', async () => {
    const { GET } = await import('./handler');
    const response = await GET(request('?metric=weight&range=1y'));
    expect(response.status).toBe(200);
    expect(loadBodySeriesInputs).toHaveBeenCalledWith('athlete-1', '1y', 'weight');
    expect(await response.json()).toEqual({
      apiVersion: 1,
      metric: 'weight',
      unit: 'kg',
      range: '1y',
      points: [],
    });
  });
});
