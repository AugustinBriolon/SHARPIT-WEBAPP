/**
 * First path segments the web app served on sharpit.app before it moved to web.sharpit.app
 * (ADR-051). Search engines still know them; on the apex they 404. Each now answers a 308 to
 * the same path on the web app, so links and indexed URLs keep working.
 */
export const LEGACY_APP_SEGMENTS = [
  'account',
  'activite',
  'adaptation',
  'admin',
  'analyses',
  'analytics',
  'appearance',
  'bilan',
  'biology',
  'body',
  'calendar',
  'calibration',
  'charge',
  'coach',
  'compte',
  'consent',
  'corps',
  'demo',
  'effort',
  'equipment',
  'expert-mode',
  'feedback',
  'foods',
  'goals',
  'history',
  'integrations',
  'journal',
  'memory',
  'moi',
  'nouvelle',
  'nutrition',
  'oauth-consent',
  'objectifs',
  'onboarding',
  'performance',
  'personalization',
  'plan',
  'planning',
  'pro',
  'profil',
  'progress',
  'progression',
  'recovery',
  'seances',
  'sejours',
  'semaine',
  'sessions',
  'settings',
  'sign-up',
  'sleep',
  'start',
  'today',
  'training',
  'trips',
  'welcome',
  'whats-new',
] as const;

/** Old app pages whose public counterpart now lives on the apex itself. */
export const LEGACY_APEX_RENAMES = [
  { source: '/about', destination: '/a-propos' },
  { source: '/help', destination: '/aide' },
] as const;

export const WEB_APP_ORIGIN = 'https://web.sharpit.app';

/** Next.js redirects for the legacy app paths, permanent (308). */
export function legacyRedirects() {
  const toWeb = LEGACY_APP_SEGMENTS.flatMap((segment) => [
    { source: `/${segment}`, destination: `${WEB_APP_ORIGIN}/${segment}`, permanent: true },
    {
      source: `/${segment}/:path*`,
      destination: `${WEB_APP_ORIGIN}/${segment}/:path*`,
      permanent: true,
    },
  ]);
  return [...LEGACY_APEX_RENAMES.map((rename) => ({ ...rename, permanent: true })), ...toWeb];
}
