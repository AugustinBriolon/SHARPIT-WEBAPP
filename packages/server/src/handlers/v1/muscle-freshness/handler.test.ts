import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const auth = vi.hoisted(() => ({ getCurrentAthleteId: vi.fn() }));
const freshness = vi.hoisted(() => ({ loadMuscleFreshness: vi.fn() }));

vi.mock('@sharpit/server/lib/auth/current-athlete', () => auth);
vi.mock('@sharpit/server/lib/strength/muscle-freshness', () => freshness);

const { GET } = await import('./handler');

const request = (query = '') => new NextRequest(`http://localhost/api/v1/muscle-freshness${query}`);

describe('GET /api/v1/muscle-freshness', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.getCurrentAthleteId.mockResolvedValue('athlete-1');
    freshness.loadMuscleFreshness.mockResolvedValue([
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
    expect(freshness.loadMuscleFreshness).toHaveBeenCalledWith(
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
    expect(freshness.loadMuscleFreshness).not.toHaveBeenCalled();
  });
});
