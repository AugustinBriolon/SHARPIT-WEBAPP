import path from 'node:path';
import type { NextConfig } from 'next';
import { API_ORIGIN } from '@sharpit/app/lib/hosts/api-host';
import { buildContentSecurityPolicy } from '@sharpit/app/lib/security/content-security-policy';
import { legacyRedirects } from './src/seo/legacy-app-paths';

/** Enforced, built from the hosts this deployment talks to (ADR-088). */
const contentSecurityPolicy = buildContentSecurityPolicy({
  // The AI-referral beacon posts to `api.` (ADR-195).
  apiOrigin: process.env.NEXT_PUBLIC_API_ORIGIN ?? API_ORIGIN,
  clerkPublishableKey: process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
  isDev: process.env.NODE_ENV === 'development',
});

/**
 * App Store Server Notifications may still be registered on the apex (ADR-044). Apple is not
 * known to follow redirects, so this one path is proxied to `api.`, which verifies the signature.
 */
const APPLE_NOTIFICATIONS_PATH = '/api/billing/apple/notifications';

/**
 * sharpit.app, the apex (ADR-048 phase 4, ADR-051): the Apple app-site association, the native
 * Garmin handoff (`/connect/*`, immutable for iOS), the legal pages and the sign-in that redeems
 * a handoff ticket, the public landing at `/` and the help centre at `/aide`. Every other path belongs to the web app on
 * `web.sharpit.app`.
 */
const nextConfig: NextConfig = {
  // CI typechecks every commit and Deploy only runs once CI is green, so the Vercel build
  // skips its own pass instead of paying for it twice.
  typescript: { ignoreBuildErrors: true },
  cacheComponents: true,
  poweredByHeader: false,
  outputFileTracingRoot: path.join(__dirname, '../../'),
  transpilePackages: ['@sharpit/app', '@sharpit/core', '@sharpit/shared', '@sharpit/ui'],
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Content-Security-Policy', value: contentSecurityPolicy },
          // Vercel's CDN answers `*` by default; nothing on another origin reads these pages.
          { key: 'Access-Control-Allow-Origin', value: 'https://sharpit.app' },
        ],
      },
    ];
  },
  async redirects() {
    return [
      // The web app's old apex URLs, still known to search engines (ADR-051).
      ...legacyRedirects(),
      // Clients still calling the apex API (pre-`api.` builds): 308 keeps the method and body.
      {
        source: '/api/:path((?!billing/apple/notifications$).*)',
        destination: `${API_ORIGIN}/api/:path`,
        permanent: true,
      },
    ];
  },
  async rewrites() {
    return [
      { source: APPLE_NOTIFICATIONS_PATH, destination: `${API_ORIGIN}${APPLE_NOTIFICATIONS_PATH}` },
    ];
  },
};

export default nextConfig;
