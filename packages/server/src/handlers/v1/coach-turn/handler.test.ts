import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const auth = vi.hoisted(() => ({ getCurrentAthleteId: vi.fn() }));
const db = vi.hoisted(() => ({ conversation: { findFirst: vi.fn() } }));
const registry = vi.hoisted(() => ({ isTurnRunning: vi.fn(), requestTurnStop: vi.fn() }));

vi.mock('@sharpit/server/lib/auth/current-athlete', () => auth);
vi.mock('@sharpit/db/client', () => ({ prisma: db }));
vi.mock('@sharpit/server/lib/coach/chat/coach-turn-registry', () => registry);

const { DELETE, GET } = await import('./handler');

const URL_BASE = 'http://localhost/api/v1/coach/turn';

describe('/api/v1/coach/turn', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.getCurrentAthleteId.mockResolvedValue('athlete-1');
    db.conversation.findFirst.mockResolvedValue({ id: 'c1' });
    registry.isTurnRunning.mockResolvedValue(true);
  });

  it('says whether the answer is still being written', async () => {
    const res = await GET(new NextRequest(`${URL_BASE}?conversationId=c1`));
    expect(await res.json()).toEqual({ apiVersion: 1, running: true });
    expect(db.conversation.findFirst).toHaveBeenCalledWith({
      where: { id: 'c1', athleteId: 'athlete-1' },
      select: { id: true },
    });
  });

  it('stops the athlete’s own turn only', async () => {
    const res = await DELETE(
      new NextRequest(`${URL_BASE}?conversationId=c1`, { method: 'DELETE' }),
    );
    expect(res.status).toBe(204);
    expect(registry.requestTurnStop).toHaveBeenCalledWith('c1');

    db.conversation.findFirst.mockResolvedValue(null);
    const other = await DELETE(
      new NextRequest(`${URL_BASE}?conversationId=x`, { method: 'DELETE' }),
    );
    expect(other.status).toBe(404);
    expect(registry.requestTurnStop).toHaveBeenCalledTimes(1);
  });

  it('needs a conversation', async () => {
    expect((await GET(new NextRequest(URL_BASE))).status).toBe(400);
  });
});
