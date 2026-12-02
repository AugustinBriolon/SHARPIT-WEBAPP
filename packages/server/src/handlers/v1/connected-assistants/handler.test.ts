import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@sharpit/server/lib/auth/current-athlete', () => ({
  getCurrentAthleteId: vi.fn(async () => 'a1'),
}));
const list = vi.fn();
const revoke = vi.fn();
vi.mock('@sharpit/server/lib/mcp/connected-assistants', () => ({
  listConnectedAssistants: (...args: unknown[]) => list(...args),
  revokeConnectedAssistant: (...args: unknown[]) => revoke(...args),
}));

const { GET } = await import('./handler');
const { DELETE } = await import('./[id]/handler');

const params = (id: string) => ({ params: Promise.resolve({ id }) });

beforeEach(() => vi.clearAllMocks());

describe('/api/v1/connected-assistants', () => {
  it('lists the signed-in athlete’s assistants', async () => {
    list.mockResolvedValue([{ id: 'ca1', name: 'Claude' }]);
    const response = await GET();
    expect(list).toHaveBeenCalledWith('a1');
    expect(await response.json()).toEqual({
      apiVersion: 1,
      assistants: [{ id: 'ca1', name: 'Claude' }],
    });
  });

  it('answers 204 once revoked, scoped to the athlete', async () => {
    revoke.mockResolvedValue('revoked');
    const response = await DELETE(new Request('http://x'), params('ca1'));
    expect(response.status).toBe(204);
    expect(revoke).toHaveBeenCalledWith('a1', 'ca1');
  });

  it('answers 404 for a row the athlete does not own', async () => {
    revoke.mockResolvedValue('not_found');
    expect((await DELETE(new Request('http://x'), params('ca9'))).status).toBe(404);
  });

  it('answers 502 revoke_failed when Clerk refused', async () => {
    revoke.mockResolvedValue('revoke_failed');
    const response = await DELETE(new Request('http://x'), params('ca1'));
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: 'revoke_failed' });
  });
});
