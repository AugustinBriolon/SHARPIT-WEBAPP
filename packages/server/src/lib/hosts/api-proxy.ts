import { type NextFetchEvent, type NextRequest, NextResponse } from 'next/server';
import { clerkMiddleware } from '@clerk/nextjs/server';
import { isDevClerkBypass } from '@sharpit/app/lib/dev/dev-auth';
import {
  apiHostError,
  isMcpPath,
  isSelfAuthenticatedPath,
  screenApiHostRequest,
  sealApiHostResponse,
} from '@sharpit/app/lib/hosts/api-host';
import {
  DEMO_READ_ONLY_ERROR,
  isDemoBlockedRequest,
  isDemoClerkUser,
} from '@sharpit/app/lib/demo/demo-identity';
import {
  guestIdForToken,
  guestTokenFromAuthorization,
  isGuestAllowedRequest,
} from '@sharpit/server/lib/auth/guest-token';
import {
  checkRateLimit,
  rateLimiters,
  rateLimitJsonResponse,
} from '@sharpit/server/lib/rate-limit';

/** Flooding backstop for every authenticated API call — generous, per athlete. */
export async function rateLimitApiUser(
  userId: string,
  pathname: string,
): Promise<NextResponse | null> {
  if (!pathname.startsWith('/api/')) {
    return null;
  }
  // Fail closed: without Upstash the whole authenticated API must not become
  // an unbounded flood/cost surface. Local `development` still bypasses via
  // isRateLimitBypassed().
  const result = await checkRateLimit(rateLimiters.apiGeneral, userId, { failClosed: true });
  if (result.ok) {
    return null;
  }
  const limited = rateLimitJsonResponse(result);
  return NextResponse.json(limited.body, { status: limited.status });
}

/**
 * A guest athlete's token (ADR-190) is not a Clerk session: it opens the first run's routes and
 * nothing else. The route's `getCurrentAthleteId` checks that the guest exists and still lives.
 */
async function admitGuest(req: NextRequest): Promise<NextResponse | null> {
  const token = guestTokenFromAuthorization(req.headers.get('authorization'));
  if (!token || !isGuestAllowedRequest(req.method, req.nextUrl.pathname)) {
    return apiHostError(req, 401, 'Invalid or expired token');
  }
  return rateLimitApiUser(await guestIdForToken(token), req.nextUrl.pathname);
}

// Bearer only: no page, no sign-in redirect, no handshake — a missing or rejected token is a
// 401 JSON, never Clerk's 404 rewrite.
const bearerProxy = clerkMiddleware(async (auth, req) => {
  const { userId } = await auth();
  if (!userId) {
    return admitGuest(req);
  }
  if (isDemoBlockedRequest(req.method, req.nextUrl.pathname) && (await isDemoClerkUser(userId))) {
    return NextResponse.json({ error: DEMO_READ_ONLY_ERROR }, { status: 403 });
  }
  return rateLimitApiUser(userId, req.nextUrl.pathname);
});

function asNextResponse(response: Response): NextResponse {
  return response instanceof NextResponse ? response : new NextResponse(response.body, response);
}

/**
 * The `api.` contract as a proxy (ADR-048): JSON only, Bearer only, no cookie, no cached
 * authenticated answer, CORS for Sharpit's web pages only. `apps/api` runs it on every request.
 *
 * Crons carry `Bearer <CRON_SECRET>`, which is not a Clerk token, and OAuth callbacks and App
 * Store notifications carry none: they skip Clerk and their route authenticates the caller
 * (cron secret, signed `state`, signed payload) and refuses everything it cannot verify.
 *
 * `/mcp` and its `/.well-known` metadata (ADR-167) pass untouched: OAuth access tokens are not
 * session tokens, and the route answers its own challenge.
 *
 * The local dev bypass (`DEV_BYPASS_CLERK`, development only) has no Clerk session to send:
 * it skips the Bearer and Clerk, and `getCurrentAthleteId` resolves the local athlete.
 */
export async function apiProxy(req: NextRequest, event: NextFetchEvent): Promise<NextResponse> {
  // The MCP connector authenticates OAuth tokens in its route and sets its own headers.
  if (isMcpPath(req.nextUrl.pathname)) {
    return NextResponse.next();
  }
  const devBypass = isDevClerkBypass();
  const screened = screenApiHostRequest(req, { requireBearer: !devBypass });
  if (screened) {
    return screened;
  }
  if (devBypass || isSelfAuthenticatedPath(req.nextUrl.pathname)) {
    return sealApiHostResponse(req, NextResponse.next());
  }
  const response = (await bearerProxy(req, event)) ?? NextResponse.next();
  return sealApiHostResponse(req, asNextResponse(response));
}
