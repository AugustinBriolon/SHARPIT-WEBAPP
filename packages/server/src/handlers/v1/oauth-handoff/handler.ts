import { type NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { createSignInTicket } from '@sharpit/app/lib/auth/sign-in-ticket';
import {
  NATIVE_OAUTH_HANDOFF_ORIGIN,
  type NativeOAuthProvider,
  nativeOAuthCallbackPath,
  nativeOAuthHandoffEntryUrl,
  nativeOAuthProviderLabel,
} from '@sharpit/app/lib/integrations/oauth-native-handoff';
import { publicOriginFromRequest } from '@sharpit/app/lib/integrations/oauth-public-origin';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import { nativeOAuthAuthorize } from '@sharpit/server/lib/integrations/native-oauth-authorize';
import { createConnectState } from '@sharpit/server/lib/integrations/oauth-state';
import { requireProviderConnectConsent } from '@sharpit/server/lib/privacy/consent-store';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

/** Production always hands off on the apex; a local server hands off on itself. */
function handoffOrigin(request: NextRequest): string {
  return process.env.NODE_ENV === 'production'
    ? NATIVE_OAUTH_HANDOFF_ORIGIN
    : request.nextUrl.origin;
}

/**
 * A guest (ADR-190) has no Clerk user to sign a browser in as, so no ticket: the app opens the
 * provider's sign-in itself, and the signed state names the guest for the callback, which
 * arrives with no session anyway (ADR-048).
 */
async function guestHandoff(request: NextRequest, provider: NativeOAuthProvider) {
  let athleteId: string;
  try {
    athleteId = await getCurrentAthleteId();
  } catch {
    return NextResponse.json({ error: 'Non authentifié' }, { status: 401, headers: NO_STORE });
  }
  const consentBlock = await requireProviderConnectConsent(athleteId, provider);
  if (consentBlock) {
    return consentBlock;
  }
  const authorize = nativeOAuthAuthorize(provider, publicOriginFromRequest(request));
  if (!authorize) {
    return NextResponse.json(
      { error: `Connexion ${nativeOAuthProviderLabel(provider)} indisponible pour le moment.` },
      { status: 503, headers: NO_STORE },
    );
  }
  const state = createConnectState({
    provider,
    athleteId,
    returnTo: nativeOAuthCallbackPath(provider),
    dataClass: null,
    webOrigin: handoffOrigin(request),
    redirectUri: authorize.redirectUri,
  });
  return NextResponse.json({ apiVersion: 1, url: authorize.url(state) }, { headers: NO_STORE });
}

/**
 * The page the iOS app opens in an in-app authentication session to connect an OAuth
 * provider (Strava / Google / Withings). Same ticket posture as Garmin (ADR-047).
 */
export function createNativeOAuthHandoffPost(provider: NativeOAuthProvider) {
  return async function POST(request: NextRequest) {
    const { userId } = await auth();
    if (!userId) {
      return guestHandoff(request, provider);
    }

    try {
      const token = await createSignInTicket(userId);
      return NextResponse.json(
        {
          apiVersion: 1,
          url: nativeOAuthHandoffEntryUrl(handoffOrigin(request), token, provider),
        },
        { headers: NO_STORE },
      );
    } catch (error) {
      console.error(`[api/v1/${provider}/handoff]`, {
        name: error instanceof Error ? error.name : 'Error',
      });
      return NextResponse.json(
        {
          error: `Connexion ${nativeOAuthProviderLabel(provider)} indisponible pour le moment.`,
        },
        { status: 500, headers: NO_STORE },
      );
    }
  };
}
