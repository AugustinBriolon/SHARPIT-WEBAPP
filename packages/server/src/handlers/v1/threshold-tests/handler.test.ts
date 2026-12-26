import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const auth = vi.hoisted(() => ({ getCurrentAthleteId: vi.fn() }));
const service = vi.hoisted(() => {
  class ThresholdTestError extends Error {
    constructor(readonly code: string) {
      super(code);
    }
  }
  return {
    ThresholdTestError,
    loadThresholdTestStatus: vi.fn(),
    scheduleThresholdTest: vi.fn(),
    applyThresholdTestResult: vi.fn(),
  };
});
vi.mock('@sharpit/server/lib/auth/current-athlete', () => auth);
vi.mock('@sharpit/server/lib/threshold/threshold-test-service', () => service);

const { GET, POST, applyResult } = await import('./handler');
const URL_BASE = 'http://localhost/api/v1/threshold-tests';
const post = (url: string, body: unknown) =>
  new NextRequest(url, { method: 'POST', body: JSON.stringify(body) });
const params = (sessionId: string) => ({ params: Promise.resolve({ sessionId }) });

describe('/api/v1/threshold-tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.getCurrentAthleteId.mockResolvedValue('a1');
  });

  it('reads the status', async () => {
    service.loadThresholdTestStatus.mockResolvedValue({ due: [], scheduled: [], results: [] });
    const res = await GET();
    expect(await res.json()).toEqual({ apiVersion: 1, due: [], scheduled: [], results: [] });
  });

  it('schedules a known test on a day, and refuses anything else', async () => {
    service.scheduleThresholdTest.mockResolvedValue({ id: 's1' });
    const res = await POST(post(URL_BASE, { testId: 'swim-css', date: '2026-12-02' }));
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ apiVersion: 1, sessionId: 's1', date: '2026-12-02' });
    expect(service.scheduleThresholdTest).toHaveBeenCalledWith(
      'a1',
      'swim-css',
      '2026-12-02',
      undefined,
    );

    expect((await POST(post(URL_BASE, { testId: 'ramp', date: '2026-12-02' }))).status).toBe(400);
    expect((await POST(post(URL_BASE, { testId: 'swim-css', date: 'demain' }))).status).toBe(400);
  });

  it('puts a test in the place of a session, and says when that session has changed', async () => {
    service.scheduleThresholdTest.mockResolvedValueOnce({ id: 's9' });
    const asked = { testId: 'bike-ftp-20', date: '2026-12-03', replacesSessionId: 's9' };
    expect((await POST(post(URL_BASE, asked))).status).toBe(201);
    expect(service.scheduleThresholdTest).toHaveBeenCalledWith(
      'a1',
      'bike-ftp-20',
      '2026-12-03',
      's9',
    );
    service.scheduleThresholdTest.mockRejectedValueOnce(
      new service.ThresholdTestError('session_moved'),
    );
    const res = await POST(post(URL_BASE, asked));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ code: 'SESSION_MOVED' });
  });

  it('applies a result, the swim times passed through', async () => {
    service.applyThresholdTestResult.mockResolvedValue({ swimCssSecPer100m: 96 });
    const res = await applyResult(
      post(`${URL_BASE}/s1/apply`, { seconds400: 360, seconds200: 168 }),
      params('s1'),
    );
    expect(await res.json()).toEqual({ apiVersion: 1, applied: { swimCssSecPer100m: 96 } });
    expect(service.applyThresholdTestResult).toHaveBeenCalledWith('a1', 's1', {
      seconds400: 360,
      seconds200: 168,
    });
  });

  it('maps the service’s refusals', async () => {
    service.applyThresholdTestResult.mockRejectedValue(new service.ThresholdTestError('no_result'));
    const res = await applyResult(post(`${URL_BASE}/s1/apply`, {}), params('s1'));
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ code: 'NO_RESULT' });
    service.applyThresholdTestResult.mockRejectedValue(new service.ThresholdTestError('not_found'));
    expect((await applyResult(post(`${URL_BASE}/x/apply`, {}), params('x'))).status).toBe(404);
  });
});
