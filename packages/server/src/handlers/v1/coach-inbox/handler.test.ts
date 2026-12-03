import { beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ getCurrentAthleteId: vi.fn() }));
const inbox = vi.hoisted(() => ({ coachInboxStatus: vi.fn() }));

vi.mock('@sharpit/server/lib/auth/current-athlete', () => auth);
vi.mock('@sharpit/server/lib/coach/coach-inbox', () => inbox);
vi.mock('@sharpit/server/lib/journal/wellness-checkin', () => ({
  todayTrainingDayIdForAthlete: vi.fn(async () => '2026-11-30'),
}));

const { GET } = await import('./handler');

describe('GET /api/v1/coach/inbox', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.getCurrentAthleteId.mockResolvedValue('athlete-1');
  });

  it('says which conversation is the inbox and when its messages came', async () => {
    inbox.coachInboxStatus.mockResolvedValue({
      conversationId: 'c1',
      recent: ['2026-11-30T06:00:00.000Z'],
    });
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      apiVersion: 1,
      conversationId: 'c1',
      recent: ['2026-11-30T06:00:00.000Z'],
    });
    expect(inbox.coachInboxStatus).toHaveBeenCalledWith('athlete-1', '2026-11-30');
  });

  it('is a 500 without detail when the read fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    inbox.coachInboxStatus.mockRejectedValue(new Error('db'));
    const res = await GET();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ code: 'INTERNAL_ERROR' });
  });
});
