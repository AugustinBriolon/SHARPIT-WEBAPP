import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toClerkAuthInfo } from '@clerk/mcp-tools/next';
import type { ServerContext } from '@modelcontextprotocol/server';

vi.mock('server-only', () => ({}));
vi.mock('@sharpit/server/lib/auth/current-athlete', () => ({
  findActiveAthleteIdForClerkUser: vi.fn(async (userId: string) =>
    userId === 'user_known' ? 'athlete_known' : null,
  ),
}));
vi.mock('@sharpit/server/lib/rate-limit', () => ({
  checkRateLimit: vi.fn(async () => ({ ok: true })),
  rateLimiters: { apiGeneral: {} },
}));
vi.mock('@sharpit/server/lib/mcp/athlete-data-tools', () => ({ ATHLETE_DATA_TOOLS: [] }));
vi.mock('@sharpit/server/lib/mcp/connected-assistants', () => ({
  recordAssistantCall: vi.fn(async () => 'ok'),
}));

const { callAthleteDataTool } = await import('./server');
const { checkRateLimit } = await import('@sharpit/server/lib/rate-limit');
const { recordAssistantCall } = await import('@sharpit/server/lib/mcp/connected-assistants');

const tool = {
  name: 'get_athlete_profile',
  description: 'test',
  inputSchema: {} as never,
  run: vi.fn(async (athleteId: string) => ({ athleteId })),
};

function contextFor(userId: string | null): ServerContext {
  const authInfo =
    userId &&
    toClerkAuthInfo(
      {
        isAuthenticated: true,
        tokenType: 'oauth_token',
        id: 'oat_1',
        subject: userId,
        userId,
        clientId: 'client_1',
        scopes: ['profile'],
        getToken: async () => 'token',
      } as never,
      'token',
    );
  return { http: authInfo ? { authInfo } : {} } as unknown as ServerContext;
}

describe('callAthleteDataTool (ADR-167)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'info').mockImplementation(() => {});
  });

  it('runs the tool for the athlete behind the Clerk token', async () => {
    const result = await callAthleteDataTool(tool, {}, contextFor('user_known'));

    expect(result.isError).toBeUndefined();
    expect(tool.run).toHaveBeenCalledWith('athlete_known', {});
    expect(result.content).toEqual([{ type: 'text', text: '{"athleteId":"athlete_known"}' }]);
  });

  it('refuses a call without Clerk auth info', async () => {
    const result = await callAthleteDataTool(tool, {}, contextFor(null));
    expect(result.isError).toBe(true);
    expect(tool.run).not.toHaveBeenCalled();
  });

  it('refuses a Clerk user with no active athlete, without creating one', async () => {
    const result = await callAthleteDataTool(tool, {}, contextFor('user_unknown'));
    expect(result.isError).toBe(true);
    expect(tool.run).not.toHaveBeenCalled();
  });

  it('refuses when the rate limit is reached', async () => {
    vi.mocked(checkRateLimit).mockResolvedValueOnce({ ok: false } as never);
    const result = await callAthleteDataTool(tool, {}, contextFor('user_known'));
    expect(result.isError).toBe(true);
    expect(tool.run).not.toHaveBeenCalled();
  });

  it('logs the tool name and latency only, and hides the error from the assistant', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    tool.run.mockRejectedValueOnce(new Error('db down for athlete_known'));
    const result = await callAthleteDataTool(tool, {}, contextFor('user_known'));

    expect(result.isError).toBe(true);
    expect(JSON.stringify(result)).not.toContain('athlete_known');
    expect(console.info).toHaveBeenCalledWith(
      expect.stringMatching(/^\[mcp\] get_athlete_profile error \d+ms$/),
    );
    error.mockRestore();
  });

  it('records the assistant behind the token, and a failed write never fails the call', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await callAthleteDataTool(tool, {}, contextFor('user_known'));
    expect(recordAssistantCall).toHaveBeenCalledWith({
      athleteId: 'athlete_known',
      clientId: 'client_1',
      token: 'token',
      tokenId: 'oat_1',
    });

    vi.mocked(recordAssistantCall).mockRejectedValueOnce(new Error('db down token'));
    const result = await callAthleteDataTool(tool, {}, contextFor('user_known'));
    expect(result.isError).toBeUndefined();
    expect(error).toHaveBeenCalledWith('[mcp] recording the assistant failed', 'Error');
    error.mockRestore();
  });

  it('refuses the token of an assistant the athlete revoked in SharpIt', async () => {
    vi.mocked(recordAssistantCall).mockResolvedValueOnce('revoked');
    const result = await callAthleteDataTool(tool, {}, contextFor('user_known'));
    expect(result.isError).toBe(true);
    expect(tool.run).not.toHaveBeenCalled();
  });
});
