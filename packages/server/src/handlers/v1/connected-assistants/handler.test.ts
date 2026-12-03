import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@sharpit/server/lib/auth/current-athlete', () => ({
  getCurrentAthleteId: vi.fn(async () => 'a1'),
}));
const list = vi.fn();
const revoke = vi.fn();
const consent = vi.fn();
vi.mock('@sharpit/server/lib/mcp/connected-assistants', () => ({
  listConnectedAssistants: (...args: unknown[]) => list(...args),
  revokeConnectedAssistant: (...args: unknown[]) => revoke(...args),
  recordAssistantConsent: (...args: unknown[]) => consent(...args),
}));

const { GET } = await import('./handler');
const { DELETE } = await import('./[id]/handler');
const { POST } = await import('./consent/handler');

const consentRequest = (body: unknown) =>
  new Request('http://x', { method: 'POST', body: JSON.stringify(body) });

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

  it('answers 502 revoke_failed when the revocation could not be recorded', async () => {
    revoke.mockResolvedValue('revoke_failed');
    const response = await DELETE(new Request('http://x'), params('ca1'));
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: 'revoke_failed' });
  });

  it('records the signed-in athlete’s consent for a CIMD URL or a plain client id', async () => {
    const cimd = 'https://claude.ai/oauth/mcp-oauth-client-metadata';
    expect((await POST(consentRequest({ clientId: cimd }))).status).toBe(204);
    expect((await POST(consentRequest({ clientId: 'client_Ab-1' }))).status).toBe(204);
    expect(consent.mock.calls).toEqual([
      ['a1', cimd],
      ['a1', 'client_Ab-1'],
    ]);
  });

  it.each([
    ['no client id', {}],
    ['a non-string', { clientId: 42 }],
    ['an http URL', { clientId: 'http://claude.ai/meta' }],
    ['spaces', { clientId: 'client abc' }],
    ['more than 512 characters', { clientId: `https://a.dev/${'x'.repeat(500)}` }],
  ])('refuses %s with 400', async (_label, body) => {
    const response = await POST(consentRequest(body));
    expect(response.status).toBe(400);
    expect(consent).not.toHaveBeenCalled();
  });
});
