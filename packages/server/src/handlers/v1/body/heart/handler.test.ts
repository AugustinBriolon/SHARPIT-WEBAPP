import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@sharpit/server/lib/auth/current-athlete', () => ({
  getCurrentAthleteId: vi.fn().mockResolvedValue('athlete-1'),
}));
const loadDayCurves = vi.fn();
vi.mock('@sharpit/server/lib/body/day-heart', () => ({
  loadDayCurves,
  DAY_HEART_SLOT_MINUTES: 10,
}));

const { GET } = await import('./handler');
const request = (query = '') => new NextRequest(`https://sharpit.app/api/v1/body/heart${query}`);

describe('GET /api/v1/body/heart', () => {
  beforeEach(() => {
    loadDayCurves.mockReset();
  });

  it('serves the day asked for, silences as null', async () => {
    loadDayCurves.mockResolvedValue({
      bpm: [54, null, 106],
      battery: [80, null],
      batterySource: 'garmin',
    });
    const res = await GET(request('?trainingDayId=2026-12-24'));
    expect(await res.json()).toEqual({
      apiVersion: 1,
      trainingDayId: '2026-12-24',
      slotMinutes: 10,
      bpm: [54, null, 106],
      battery: [80, null],
      batterySource: 'garmin',
    });
    expect(loadDayCurves).toHaveBeenCalledWith('athlete-1', '2026-12-24');
  });

  it('refuses a missing or malformed day', async () => {
    expect((await GET(request())).status).toBe(400);
    expect((await GET(request('?trainingDayId=today'))).status).toBe(400);
    expect(loadDayCurves).not.toHaveBeenCalled();
  });

  it('answers 500 when the read fails', async () => {
    loadDayCurves.mockRejectedValue(new Error('down'));
    expect((await GET(request('?trainingDayId=2026-12-24'))).status).toBe(500);
  });
});
