/**
 * A guest athlete's token (ADR-190): what the iPhone holds between the first answers of the
 * first run and sign-up. No database here — the proxy imports this file.
 */
export const GUEST_TOKEN_PREFIX = 'sg_';

/** What a provisional profile carries in `clerkUserId`. A Clerk id is always `user_…`. */
export const GUEST_ID_PREFIX = 'guest_';

const GUEST_TOKEN_PATTERN = /^sg_[A-Za-z0-9_-]{43}$/;

export function isGuestToken(value: string): boolean {
  return GUEST_TOKEN_PATTERN.test(value);
}

/** The guest token a request carries as its Bearer, or null. */
export function guestTokenFromAuthorization(header: string | null): string | null {
  const token = /^Bearer\s+(\S+)$/i.exec(header ?? '')?.[1] ?? '';
  return isGuestToken(token) ? token : null;
}

/** Only the hash is stored: a leaked database row signs nobody in. */
export async function guestIdForToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return GUEST_ID_PREFIX + Buffer.from(digest).toString('hex');
}

/**
 * Everything a guest may call: what the first run writes before sign-up, and the week it
 * generates, with the history it reads — Apple Health's and a linked source's. Nothing else — no
 * chat, no purchase, no export, no deletion.
 */
const GUEST_ROUTES: ReadonlyArray<{ methods: readonly string[]; path: RegExp }> = [
  { methods: ['GET', 'PATCH'], path: /^\/api\/v1\/athlete-profile$/ },
  { methods: ['POST'], path: /^\/api\/v1\/goals$/ },
  // A goal changed before sign-up: the wizard removes the earlier one, then creates the new.
  { methods: ['DELETE'], path: /^\/api\/v1\/goals\/[A-Za-z0-9_-]+$/ },
  { methods: ['POST'], path: /^\/api\/v1\/physical-notes$/ },
  // An answer corrected before sign-up takes the first one away, or it would still stop the week.
  { methods: ['DELETE'], path: /^\/api\/v1\/physical-notes\/[A-Za-z0-9_-]+$/ },
  { methods: ['PUT'], path: /^\/api\/v1\/health-grounds$/ },
  { methods: ['GET', 'POST'], path: /^\/api\/v1\/privacy\/consent$/ },
  { methods: ['POST'], path: /^\/api\/v1\/body-weight$/ },
  { methods: ['POST'], path: /^\/api\/v1\/coach\/plan$/ },
  { methods: ['POST'], path: /^\/api\/v1\/coach\/plan\/jobs$/ },
  { methods: ['GET'], path: /^\/api\/v1\/coach\/plan\/jobs\/[A-Za-z0-9_-]+$/ },
  // Apple Health, switched on before the week is written so the coach reads a history.
  { methods: ['POST'], path: /^\/api\/v1\/apple-health\/link$/ },
  { methods: ['POST'], path: /^\/api\/v1\/health-samples$/ },
  { methods: ['POST'], path: /^\/api\/v1\/health-workouts$/ },
  // A source linked before sign-up: its sign-in, the pull that follows, and its way out.
  { methods: ['POST'], path: /^\/api\/v1\/(strava|garmin|withings|google)\/(handoff|disconnect)$/ },
  { methods: ['POST'], path: /^\/api\/v1\/sync$/ },
  { methods: ['GET'], path: /^\/api\/v1\/sync-status$/ },
];

export function isGuestAllowedRequest(method: string, pathname: string): boolean {
  return GUEST_ROUTES.some((route) => route.methods.includes(method) && route.path.test(pathname));
}
