import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const auth = vi.hoisted(() => ({ getCurrentAthleteId: vi.fn() }));
const service = vi.hoisted(() => {
  class PostSessionAnswerError extends Error {
    constructor(readonly status: 400 | 404) {
      super('answer');
    }
  }
  return {
    PostSessionAnswerError,
    postSessionStatus: vi.fn(),
    recordPostSessionAnswer: vi.fn(),
  };
});

vi.mock('@sharpit/server/lib/auth/current-athlete', () => auth);
vi.mock('@sharpit/server/lib/post-session/post-session-check-in-service', () => service);

const { GET, POST } = await import('./handler');

const URL_BASE = 'http://localhost/api/v1/post-session-check-in';
const STATUS = { checkIn: null, adaptFocus: 'Allège la suite.' };

function post(body: unknown) {
  return new NextRequest(URL_BASE, { method: 'POST', body: JSON.stringify(body) });
}

describe('/api/v1/post-session-check-in', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    auth.getCurrentAthleteId.mockResolvedValue('athlete-1');
    service.postSessionStatus.mockResolvedValue(STATUS);
    service.recordPostSessionAnswer.mockResolvedValue(STATUS);
  });

  it('reads the status of a session', async () => {
    const res = await GET(new NextRequest(`${URL_BASE}?activityId=act-1`));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ apiVersion: 1, ...STATUS });
    expect(service.postSessionStatus).toHaveBeenCalledWith('athlete-1', 'act-1', 'fr');
  });

  it('needs an activity, and says when it is not the athlete’s', async () => {
    expect((await GET(new NextRequest(URL_BASE))).status).toBe(400);
    service.postSessionStatus.mockResolvedValue(null);
    expect((await GET(new NextRequest(`${URL_BASE}?activityId=x`))).status).toBe(404);
  });

  it('records an answer and returns the status', async () => {
    const answer = { activityId: 'act-1', kind: 'feeling', answer: 'hard' };
    const res = await POST(post(answer));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ apiVersion: 1, ...STATUS });
    expect(service.recordPostSessionAnswer).toHaveBeenCalledWith('athlete-1', answer, 'fr');
  });

  it('rejects a malformed answer before touching anything', async () => {
    const res = await POST(post({ activityId: 'act-1', kind: 'mood', answer: 'hard' }));
    expect(res.status).toBe(400);
    expect(service.recordPostSessionAnswer).not.toHaveBeenCalled();
  });

  it('maps the service’s refusals', async () => {
    service.recordPostSessionAnswer.mockRejectedValue(new service.PostSessionAnswerError(404));
    const res = await POST(
      post({ activityId: 'act-1', kind: 'pain', noteId: 'n', answer: 'none' }),
    );
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ code: 'NOT_FOUND' });
  });
});
