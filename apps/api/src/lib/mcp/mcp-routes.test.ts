import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
// Outside a Next request there is no connection to wait for.
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  connection: async () => {},
}));
// Never reached: a request without a token is refused before any data read.
vi.mock('./server', () => ({ registerAthleteDataTools: vi.fn() }));

const RESOURCE = 'https://api.sharpit.app/mcp';
const METADATA = 'https://api.sharpit.app/.well-known/oauth-protected-resource/mcp';
// A made-up development key: its payload only names the Frontend API host.
const PUBLISHABLE_KEY = `pk_test_${Buffer.from('example.clerk.accounts.dev$').toString('base64')}`;

function initialize(headers: Record<string, string> = {}) {
  return new Request(RESOURCE, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...headers,
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
  });
}

describe('MCP connector routes (ADR-167)', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY', PUBLISHABLE_KEY);
    vi.stubEnv('CLERK_SECRET_KEY', 'sk_test_unused');
  });
  afterEach(() => vi.unstubAllEnvs());

  describe('with MCP_RESOURCE_URL set', () => {
    beforeEach(() => vi.stubEnv('MCP_RESOURCE_URL', RESOURCE));

    it('answers a request without a token with a 401 challenge naming the metadata', async () => {
      const { POST } = await import('../../app/mcp/route');
      const response = await POST(initialize());

      expect(response.status).toBe(401);
      const challenge = response.headers.get('www-authenticate') ?? '';
      expect(challenge).toMatch(/^Bearer /);
      expect(challenge).toContain(`resource_metadata="${METADATA}"`);
    });

    it('serves the protected resource metadata for /mcp', async () => {
      const { GET } = await import('../../app/.well-known/oauth-protected-resource/mcp/route');
      const response = await GET(new Request(METADATA));
      const body = (await response.json()) as Record<string, unknown>;

      expect(response.status).toBe(200);
      expect(body.resource).toBe(RESOURCE);
      expect(body.authorization_servers).toEqual(['https://example.clerk.accounts.dev']);
      expect(body.scopes_supported).toEqual(['profile']);
    });
  });

  it('fails closed when MCP_RESOURCE_URL is missing', async () => {
    vi.stubEnv('MCP_RESOURCE_URL', '');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { POST } = await import('../../app/mcp/route');
    const metadata = await import('../../app/.well-known/oauth-protected-resource/mcp/route');

    expect((await POST(initialize({ authorization: 'Bearer anything' }))).status).toBe(503);
    expect((await metadata.GET(new Request(METADATA))).status).toBe(503);
  });
});
