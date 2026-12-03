import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = {
  findUnique: vi.fn(),
  findFirst: vi.fn(),
  findMany: vi.fn(),
  upsert: vi.fn(),
  update: vi.fn(),
};
vi.mock('@sharpit/db/client', () => ({ prisma: { connectedAssistant: db } }));

const listApps = vi.fn();
const revokeToken = vi.fn();
vi.mock('@clerk/nextjs/server', () => ({
  clerkClient: vi.fn(async () => ({ oauthApplications: { list: listApps, revokeToken } })),
}));

process.env.SECRET_ENCRYPTION_KEY = 'test-key';
process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY =
  'pk_live_' + Buffer.from('clerk.sharpit.app$').toString('base64');
const { decryptSecret, encryptSecret } = await import('@sharpit/server/lib/secret-box');
const {
  listConnectedAssistants,
  recordAssistantCall,
  recordAssistantConsent,
  resolveAssistantName,
  revokeConnectedAssistant,
} = await import('./connected-assistants');

const CIMD = 'https://claude.ai/oauth/mcp-oauth-client-metadata';
const now = new Date('2026-12-02T10:00:00.000Z');
const call = { athleteId: 'a1', clientId: CIMD, token: 'tok-1', tokenId: 'oat_1' };

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
  listApps.mockResolvedValue({ data: [], totalCount: 0 });
});

describe('resolveAssistantName', () => {
  it('takes the Clerk application whose client id matches exactly', async () => {
    listApps.mockResolvedValue({
      data: [
        { id: 'oa_2', clientId: 'other', name: 'Other' },
        { id: 'oa_1', clientId: CIMD, name: 'Claude' },
      ],
    });
    expect(await resolveAssistantName(CIMD)).toBe('Claude');
    expect(listApps).toHaveBeenCalledWith({ nameQuery: CIMD });
  });

  it('falls back to the metadata document client_name, then to the host', async () => {
    const fetchMock = vi.fn(async () => Response.json({ client_name: 'Claude' }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await resolveAssistantName(CIMD)).toBe('Claude');
    expect(fetchMock).toHaveBeenCalledWith(CIMD, expect.objectContaining({ redirect: 'error' }));

    fetchMock.mockRejectedValueOnce(new Error('timeout'));
    expect(await resolveAssistantName(CIMD)).toBe('claude.ai');
  });

  it('never fetches a client id that is not an https URL', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    listApps.mockRejectedValue(new Error('clerk down'));
    expect(await resolveAssistantName('client_abc')).toBe('client_abc');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('recordAssistantCall', () => {
  it('creates the row with a resolved name and the token sealed', async () => {
    db.findUnique.mockResolvedValue(null);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ client_name: 'Claude' })),
    );

    expect(await recordAssistantCall(call, now)).toBe('ok');

    const [[{ create }]] = db.upsert.mock.calls as [[{ create: Record<string, string> }]];
    expect(create).toMatchObject({
      athleteId: 'a1',
      clientId: CIMD,
      name: 'Claude',
      tokenId: 'oat_1',
    });
    expect(create.sealedToken).not.toContain('tok-1');
    expect(decryptSecret(create.sealedToken)).toBe('tok-1');
  });

  it('writes nothing for the same token used within five minutes', async () => {
    db.findUnique.mockResolvedValue({
      name: 'Claude',
      tokenId: 'oat_1',
      revokedAt: null,
      lastUsedAt: new Date(now.getTime() - 60_000),
    });
    expect(await recordAssistantCall(call, now)).toBe('ok');
    expect(db.upsert).not.toHaveBeenCalled();
    expect(listApps).not.toHaveBeenCalled();
  });

  it('refreshes on a new token or after five minutes, without looking the name up again', async () => {
    const row = { name: 'Claude', tokenId: 'oat_1', revokedAt: null };
    db.findUnique.mockResolvedValueOnce({
      ...row,
      lastUsedAt: new Date(now.getTime() - 6 * 60_000),
    });
    await recordAssistantCall(call, now);
    db.findUnique.mockResolvedValueOnce({ ...row, lastUsedAt: now });
    await recordAssistantCall({ ...call, token: 'tok-2', tokenId: 'oat_2' }, now);

    expect(db.upsert).toHaveBeenCalledTimes(2);
    expect(db.upsert.mock.calls[1]![0].update).toMatchObject({ tokenId: 'oat_2', lastUsedAt: now });
    expect(listApps).not.toHaveBeenCalled();
  });

  it('refuses every token of a revoked client until the athlete consents again', async () => {
    const revokedAt = new Date(now.getTime() - 60_000);
    const revoked = { name: 'Claude', tokenId: 'oat_1', revokedAt, lastUsedAt: revokedAt };
    for (const consentedAt of [null, new Date(revokedAt.getTime() - 1)]) {
      db.findUnique.mockResolvedValue({ ...revoked, consentedAt });
      expect(await recordAssistantCall(call, now)).toBe('revoked');
      // A refreshed token of the revoked grant is refused too.
      expect(await recordAssistantCall({ ...call, token: 'tok-9', tokenId: 'oat_9' }, now)).toBe(
        'revoked',
      );
    }
    expect(db.upsert).not.toHaveBeenCalled();
  });

  it('takes the client back after a consent later than the revocation, and lists it again', async () => {
    const revokedAt = new Date(now.getTime() - 60_000);
    db.findUnique.mockResolvedValue({
      name: 'Claude',
      tokenId: 'oat_1',
      revokedAt,
      lastUsedAt: revokedAt,
      consentedAt: new Date(revokedAt.getTime() + 1_000),
    });
    expect(await recordAssistantCall({ ...call, token: 'tok-9', tokenId: 'oat_9' }, now)).toBe(
      'ok',
    );
    expect(db.upsert.mock.calls[0]![0].update).toMatchObject({
      revokedAt: null,
      firstUsedAt: now,
      tokenId: 'oat_9',
    });
  });

  it('names a row the consent page created on its first call', async () => {
    db.findUnique.mockResolvedValue({
      name: '',
      tokenId: null,
      revokedAt: null,
      consentedAt: now,
      lastUsedAt: now,
    });
    listApps.mockResolvedValue({ data: [{ id: 'oa_1', clientId: CIMD, name: 'Claude' }] });
    expect(await recordAssistantCall(call, now)).toBe('ok');
    expect(db.upsert.mock.calls[0]![0].update).toMatchObject({ name: 'Claude', tokenId: 'oat_1' });
  });

  it('hashes a token Clerk gives no id for, never storing it in clear', async () => {
    db.findUnique.mockResolvedValue(null);
    await recordAssistantCall({ ...call, tokenId: '' }, now);
    const [[{ create }]] = db.upsert.mock.calls as [[{ create: Record<string, string> }]];
    expect(create.tokenId).toMatch(/^[0-9a-f]{32}$/);
    expect(create.tokenId).not.toContain('tok-1');
  });
});

describe('listConnectedAssistants', () => {
  it('lists the athlete’s live assistants with their host, never the token', async () => {
    db.findMany.mockResolvedValue([
      { id: 'ca1', name: 'Claude', clientId: CIMD, firstUsedAt: now, lastUsedAt: now },
    ]);
    expect(await listConnectedAssistants('a1')).toEqual([
      {
        id: 'ca1',
        name: 'Claude',
        clientHost: 'claude.ai',
        firstUsedAt: now.toISOString(),
        lastUsedAt: now.toISOString(),
      },
    ]);
    expect(db.findMany.mock.calls[0]![0].where).toEqual({
      athleteId: 'a1',
      revokedAt: null,
      tokenId: { not: null },
    });
  });
});

describe('recordAssistantConsent', () => {
  it('stamps the consent on the athlete’s row for that client, creating it if absent', async () => {
    await recordAssistantConsent('a1', CIMD, now);
    expect(db.upsert).toHaveBeenCalledWith({
      where: { athleteId_clientId: { athleteId: 'a1', clientId: CIMD } },
      create: { athleteId: 'a1', clientId: CIMD, name: '', sealedToken: '', consentedAt: now },
      update: { consentedAt: now },
    });
  });
});

describe('revokeConnectedAssistant', () => {
  const row = { clientId: CIMD, sealedToken: encryptSecret('tok-1') };

  it('revokes at Clerk with the sealed token, then marks the row revoked', async () => {
    db.findFirst.mockResolvedValue(row);
    listApps.mockResolvedValue({ data: [{ id: 'oa_1', clientId: CIMD, name: 'Claude' }] });

    expect(await revokeConnectedAssistant('a1', 'ca1', now)).toBe('revoked');
    expect(db.findFirst.mock.calls[0]![0].where).toEqual({
      id: 'ca1',
      athleteId: 'a1',
      revokedAt: null,
    });
    expect(revokeToken).toHaveBeenCalledWith({ oauthApplicationId: 'oa_1', token: 'tok-1' });
    expect(db.update).toHaveBeenCalledWith({
      where: { id: 'ca1' },
      data: { revokedAt: now, sealedToken: '' },
    });
  });

  it('answers not_found for another athlete’s row', async () => {
    db.findFirst.mockResolvedValue(null);
    expect(await revokeConnectedAssistant('a2', 'ca1', now)).toBe('not_found');
    expect(revokeToken).not.toHaveBeenCalled();
  });

  it('without an OAuth application, posts the token to Clerk’s revocation endpoint as the public client', async () => {
    db.findFirst.mockResolvedValue(row);
    const fetchMock = vi.fn(async () => new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    expect(await revokeConnectedAssistant('a1', 'ca1', now)).toBe('revoked');

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://clerk.sharpit.app/oauth/token/revoke');
    expect(init.method).toBe('POST');
    expect(Object.fromEntries(init.body as URLSearchParams)).toEqual({
      token: 'tok-1',
      token_type_hint: 'access_token',
      client_id: CIMD,
    });
    expect(revokeToken).not.toHaveBeenCalled();
    expect(db.update).toHaveBeenCalledWith({
      where: { id: 'ca1' },
      data: { revokedAt: now, sealedToken: '' },
    });
  });

  it('marks the row revoked whatever Clerk answers, never logging the token', async () => {
    db.findFirst.mockResolvedValue(row);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 400 }));
    fetchMock.mockRejectedValueOnce(Object.assign(new Error('timeout'), { name: 'TimeoutError' }));
    expect(await revokeConnectedAssistant('a1', 'ca1', now)).toBe('revoked');
    expect(await revokeConnectedAssistant('a1', 'ca1', now)).toBe('revoked');

    listApps.mockResolvedValue({ data: [{ id: 'oa_1', clientId: CIMD, name: 'Claude' }] });
    revokeToken.mockRejectedValue(Object.assign(new Error('gone'), { status: 400 }));
    expect(await revokeConnectedAssistant('a1', 'ca1', now)).toBe('revoked');

    expect(db.update).toHaveBeenCalledTimes(3);
    expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toContain('tok-1');
  });

  it('answers revoke_failed only when the row cannot be marked', async () => {
    db.findFirst.mockResolvedValue(row);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 200 })),
    );
    db.update.mockRejectedValueOnce(new Error('db down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await revokeConnectedAssistant('a1', 'ca1', now)).toBe('revoke_failed');
  });
});
