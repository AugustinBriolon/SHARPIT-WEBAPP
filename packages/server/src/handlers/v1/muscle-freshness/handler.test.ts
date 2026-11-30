import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const auth = vi.hoisted(() => ({ getCurrentAthleteId: vi.fn() }));
const freshness = vi.hoisted(() => ({
  loadMuscleFreshnessForAthlete: vi.fn(),
  setMuscleFreshnessOverride: vi.fn(),
  canOverride: vi.fn(() => true),
  isMuscle: (value: unknown) => value === 'quads',
}));

vi.mock('@sharpit/server/lib/auth/current-athlete', () => auth);
vi.mock('@sharpit/server/lib/strength/muscle-freshness-override', () => freshness);

const { GET, PUT } = await import('./handler');

const request = (query = '') => new NextRequest(`http://localhost/api/v1/muscle-freshness${query}`);

describe('GET /api/v1/muscle-freshness', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.getCurrentAthleteId.mockResolvedValue('athlete-1');
    freshness.loadMuscleFreshnessForAthlete.mockResolvedValue([
      { muscle: 'quads', freshnessPct: 89, state: 'recovered', lastLoadedAt: null },
    ]);
  });

  it('reads a past day at its last minute', async () => {
    const res = await GET(request('?trainingDayId=2026-11-20'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      apiVersion: 1,
      trainingDayId: '2026-11-20',
      asOf: '2026-11-20T23:59:59.999Z',
      muscles: [{ muscle: 'quads', freshnessPct: 89, state: 'recovered', lastLoadedAt: null }],
    });
    expect(freshness.loadMuscleFreshnessForAthlete).toHaveBeenCalledWith(
      'athlete-1',
      new Date('2026-11-20T23:59:59.999Z'),
    );
  });

  it('reads today now when no day is given', async () => {
    const res = await GET(request());
    const body = await res.json();
    expect(body.trainingDayId).toBe(new Date().toISOString().slice(0, 10));
    expect(new Date(body.asOf).getTime()).toBeLessThanOrEqual(Date.now());
  });

  it('rejects a malformed day', async () => {
    const res = await GET(request('?trainingDayId=yesterday'));
    expect(res.status).toBe(400);
    expect(freshness.loadMuscleFreshnessForAthlete).not.toHaveBeenCalled();
  });
});

describe('PUT /api/v1/muscle-freshness (ADR-158)', () => {
  const put = (body: unknown) =>
    new NextRequest('http://localhost/api/v1/muscle-freshness', {
      method: 'PUT',
      body: JSON.stringify(body),
    });

  beforeEach(() => {
    vi.clearAllMocks();
    auth.getCurrentAthleteId.mockResolvedValue('athlete-1');
    freshness.canOverride.mockReturnValue(true);
  });

  it('sets a muscle for the athlete, and gives it back with null', async () => {
    expect((await PUT(put({ muscle: 'quads', freshnessPct: 45 }))).status).toBe(204);
    expect(freshness.setMuscleFreshnessOverride).toHaveBeenCalledWith('athlete-1', 'quads', 45);
    expect((await PUT(put({ muscle: 'quads', freshnessPct: null }))).status).toBe(204);
    expect(freshness.setMuscleFreshnessOverride).toHaveBeenLastCalledWith(
      'athlete-1',
      'quads',
      null,
    );
  });

  it('refuses an unknown muscle or a value out of range', async () => {
    expect((await PUT(put({ muscle: 'ears', freshnessPct: 45 }))).status).toBe(400);
    expect((await PUT(put({ muscle: 'quads', freshnessPct: 140 }))).status).toBe(400);
    expect(freshness.setMuscleFreshnessOverride).not.toHaveBeenCalled();
  });

  it('says so when there is nowhere to keep it', async () => {
    freshness.canOverride.mockReturnValue(false);
    expect((await PUT(put({ muscle: 'quads', freshnessPct: 45 }))).status).toBe(503);
  });
});
