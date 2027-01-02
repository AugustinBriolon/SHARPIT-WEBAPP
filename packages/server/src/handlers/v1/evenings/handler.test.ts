import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const service = vi.hoisted(() => ({
  loadEvenings: vi.fn(),
  saveEveningSettings: vi.fn(),
  changeEvening: vi.fn(),
}));
vi.mock('@sharpit/server/lib/auth/current-athlete', () => ({
  getCurrentAthleteId: vi.fn(async () => 'a1'),
}));
vi.mock('@sharpit/server/lib/evening-stretch/service', () => service);

const { GET } = await import('./handler');
const { PUT: putSettings } = await import('./settings/handler');
const { PUT: putDay } = await import('./[day]/handler');

const URL_BASE = 'http://localhost/api/v1/evenings';
const put = (body: unknown) =>
  new NextRequest(URL_BASE, { method: 'PUT', body: JSON.stringify(body) });
const onDay = (day: string) => ({ params: Promise.resolve({ day }) });

describe('/api/v1/evenings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.values(service).forEach((call) => call.mockResolvedValue({ apiVersion: 1 }));
  });

  it('reads the week of a day, this one without any', async () => {
    await GET(new NextRequest(`${URL_BASE}?day=2027-01-05`));
    expect(service.loadEvenings).toHaveBeenCalledWith('a1', '2027-01-05');
    await GET(new NextRequest(URL_BASE));
    expect(service.loadEvenings).toHaveBeenLastCalledWith('a1', undefined);
    expect((await GET(new NextRequest(`${URL_BASE}?day=2027-02-31`))).status).toBe(400);
  });

  it('takes settings it knows and refuses the others', async () => {
    expect((await putSettings(put({ perWeek: 1, startMin: null }))).status).toBe(200);
    expect(service.saveEveningSettings).toHaveBeenCalledWith('a1', { perWeek: 1, startMin: null });
    expect((await putSettings(put({ perWeek: 12 }))).status).toBe(400);
    expect((await putSettings(put({ startMin: 300 }))).status).toBe(400);
  });

  it('changes one evening', async () => {
    expect((await putDay(put({ status: 'DONE' }), onDay('2027-01-05'))).status).toBe(200);
    expect(service.changeEvening).toHaveBeenCalledWith('a1', '2027-01-05', { status: 'DONE' });
    expect((await putDay(put({ status: 'MISSED' }), onDay('2027-01-05'))).status).toBe(400);
    expect((await putDay(put({ status: 'DONE' }), onDay('demain'))).status).toBe(400);
  });
});
