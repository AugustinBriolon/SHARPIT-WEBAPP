import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@sharpit/server/lib/auth/current-athlete', () => ({
  getCurrentAthleteId: vi.fn().mockResolvedValue('athlete-1'),
}));
vi.mock('@sharpit/server/lib/journal/wellness-checkin', () => ({
  todayTrainingDayIdForAthlete: vi.fn().mockResolvedValue('2027-01-01'),
}));
const loadBodyDays = vi.fn();
vi.mock('@sharpit/server/lib/body/body-days', () => ({ loadBodyDays }));

const request = (query = '') => new NextRequest(`https://sharpit.app/api/v1/body/days${query}`);

describe('GET /api/v1/body/days', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    loadBodyDays.mockResolvedValue([]);
  });

  it("ends on the athlete's today when no day is asked for", async () => {
    const { GET } = await import('./handler');
    expect(await (await GET(request())).json()).toEqual({ apiVersion: 1, days: [] });
    expect(loadBodyDays).toHaveBeenCalledWith('athlete-1', '2027-01-01', '2027-01-01');
  });

  it('ends on the day asked for', async () => {
    const { GET } = await import('./handler');
    await GET(request('?until=2026-11-20'));
    expect(loadBodyDays).toHaveBeenCalledWith('athlete-1', '2026-11-20', '2027-01-01');
  });

  it.each(['hier', '2026-13-45'])('refuses %s', async (until) => {
    const { GET } = await import('./handler');
    expect((await GET(request(`?until=${until}`))).status).toBe(400);
    expect(loadBodyDays).not.toHaveBeenCalled();
  });
});
