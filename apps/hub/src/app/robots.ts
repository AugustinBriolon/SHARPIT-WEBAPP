import type { MetadataRoute } from 'next';
import { SITE_ORIGIN } from '@/seo/site';

const PRIVATE = ['/connect/', '/sign-in', '/sign-up'];

/**
 * Search and answer engines named one by one, so a later catch-all rule (or a firewall
 * allowlist built from this file) never shuts them out by accident: being cited by ChatGPT,
 * Perplexity, Claude or Google's AI answers starts with being crawled.
 */
export const NAMED_CRAWLERS = [
  'Googlebot',
  'Google-Extended',
  'Bingbot',
  'Applebot',
  'Applebot-Extended',
  'OAI-SearchBot',
  'ChatGPT-User',
  'GPTBot',
  'PerplexityBot',
  'Perplexity-User',
  'ClaudeBot',
  'Claude-SearchBot',
  'Claude-User',
] as const;

/** Public pages open to every crawler; the native handoff and the sign-in are not content. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: [...NAMED_CRAWLERS], allow: '/', disallow: PRIVATE },
      { userAgent: '*', allow: '/', disallow: PRIVATE },
    ],
    sitemap: `${SITE_ORIGIN}/sitemap.xml`,
  };
}
