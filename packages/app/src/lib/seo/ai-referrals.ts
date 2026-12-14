/**
 * The AI assistants whose visitors sharpit.app counts (ADR-195): the assistant is named by the
 * page the visitor came from, or by the `utm_source` some assistants add to their links.
 */
export const AI_REFERRAL_SOURCES = [
  'chatgpt',
  'perplexity',
  'gemini',
  'claude',
  'copilot',
  'mistral',
] as const;

export type AiReferralSource = (typeof AI_REFERRAL_SOURCES)[number];

const HOSTS: Record<string, AiReferralSource> = {
  'chatgpt.com': 'chatgpt',
  'chat.openai.com': 'chatgpt',
  'perplexity.ai': 'perplexity',
  'gemini.google.com': 'gemini',
  'claude.ai': 'claude',
  'copilot.microsoft.com': 'copilot',
  'chat.mistral.ai': 'mistral',
};

function sourceOfHost(host: string): AiReferralSource | null {
  const bare = host.toLowerCase().replace(/^www\./, '');
  return HOSTS[bare] ?? null;
}

/** The assistant a visit came from, or null for any other visit. */
export function aiReferralSource(
  referrer: string,
  utmSource: string | null,
): AiReferralSource | null {
  if (utmSource) {
    const fromUtm = sourceOfHost(utmSource);
    if (fromUtm) {
      return fromUtm;
    }
  }
  try {
    return referrer ? sourceOfHost(new URL(referrer).hostname) : null;
  } catch {
    return null;
  }
}

export function isAiReferralSource(value: unknown): value is AiReferralSource {
  return typeof value === 'string' && (AI_REFERRAL_SOURCES as readonly string[]).includes(value);
}

/** A sharpit.app page path as the beacon sends it: no query, no fragment, bounded. */
export const AI_REFERRAL_PATH = /^\/[a-z0-9\-/.]{0,160}$/;
