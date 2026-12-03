import { describe, expect, it, vi } from 'vitest';

vi.mock('@/client/query/fetchers/privacy', () => ({ postAssistantConsent: vi.fn() }));
const { markAssistantConsent } = await import('./assistant-consent-marker');

const CIMD = 'https://claude.ai/oauth/mcp-oauth-client-metadata';
const search = `?client_id=${encodeURIComponent(CIMD)}&scope=profile&response_type=code`;

describe('markAssistantConsent', () => {
  it('posts the URL’s client_id once, however often the effect runs', async () => {
    const post = vi.fn(async () => {});
    await markAssistantConsent(search, post);
    await markAssistantConsent(search, post);
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith(CIMD);
  });

  it('posts nothing without a client_id, and swallows a failure', async () => {
    const post = vi.fn(async () => {
      throw new Error('502');
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await markAssistantConsent('?scope=profile', post);
    expect(post).not.toHaveBeenCalled();
    await expect(markAssistantConsent('?client_id=client_abc', post)).resolves.toBeUndefined();
    expect(post).toHaveBeenCalledWith('client_abc');
    warn.mockRestore();
  });
});
