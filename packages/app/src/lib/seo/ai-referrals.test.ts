import { describe, expect, it } from 'vitest';
import { AI_REFERRAL_PATH, aiReferralSource, isAiReferralSource } from './ai-referrals';

describe('aiReferralSource', () => {
  it('names the assistant from the page the visitor came from', () => {
    expect(aiReferralSource('https://chatgpt.com/', null)).toBe('chatgpt');
    expect(aiReferralSource('https://www.perplexity.ai/search?q=x', null)).toBe('perplexity');
    expect(aiReferralSource('https://gemini.google.com/app', null)).toBe('gemini');
  });

  it('reads the utm_source an assistant adds to its links', () => {
    expect(aiReferralSource('', 'chatgpt.com')).toBe('chatgpt');
  });

  it('leaves every other visit alone', () => {
    expect(aiReferralSource('https://www.google.com/', null)).toBeNull();
    expect(aiReferralSource('', null)).toBeNull();
    expect(aiReferralSource('not a url', 'newsletter')).toBeNull();
  });
});

describe('what the route accepts', () => {
  it('takes a known source and a plain page path only', () => {
    expect(isAiReferralSource('claude')).toBe(true);
    expect(isAiReferralSource('google')).toBe(false);
    expect(AI_REFERRAL_PATH.test('/guides/vfc-basse')).toBe(true);
    expect(AI_REFERRAL_PATH.test('/guides?x=1')).toBe(false);
    expect(AI_REFERRAL_PATH.test('https://evil.example')).toBe(false);
  });
});
