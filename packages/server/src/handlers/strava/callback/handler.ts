import { NextRequest } from 'next/server';
import { prisma } from '@sharpit/db/client';
import { redirectAfterIntegrationConnect } from '@sharpit/server/lib/integrations/oauth-return';
import { claimProviderAccount } from '@sharpit/server/lib/integrations/provider-account-owner';
import {
  connectStateMatchesSession,
  readConnectState,
} from '@sharpit/server/lib/integrations/oauth-state';
import {
  exchangeCodeForToken,
  stravaIdString,
} from '@sharpit/server/lib/integrations/strava/strava';
import { encryptSecret } from '@sharpit/server/lib/secret-box';

function readOAuthParams(searchParams: URLSearchParams) {
  return {
    code: searchParams.get('code'),
    state: searchParams.get('state'),
    error: searchParams.get('error'),
  };
}

async function persistStravaAccount(
  athleteId: string,
  token: Awaited<ReturnType<typeof exchangeCodeForToken>>,
) {
  const { athlete } = token;
  if (!athlete) {
    return 'no_athlete' as const;
  }
  const stravaAthleteId = stravaIdString(athlete);
  const owner = await prisma.stravaAccount.findUnique({ where: { stravaAthleteId } });
  const free = await claimProviderAccount(owner, athleteId, (ownerAthleteId) =>
    prisma.stravaAccount.delete({ where: { athleteId: ownerAthleteId } }),
  );
  if (!free) {
    return 'linked_elsewhere' as const;
  }

  const data = {
    stravaAthleteId,
    firstName: athlete.firstname ?? null,
    lastName: athlete.lastname ?? null,
    avatarUrl: athlete.profile ?? null,
    accessTokenEnc: encryptSecret(token.access_token),
    refreshTokenEnc: encryptSecret(token.refresh_token),
    expiresAt: new Date(token.expires_at * 1000),
  };

  await prisma.stravaAccount.upsert({
    where: { athleteId },
    create: { athleteId, ...data },
    update: data,
  });
  return 'connected' as const;
}

/** Arrives with no session (ADR-048): the signed `state` names the athlete. */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const { code, state: rawState, error } = readOAuthParams(searchParams);
  const state = readConnectState(rawState, 'strava');

  if (error) {
    return redirectAfterIntegrationConnect(request, state, 'strava', 'denied');
  }
  if (!code || !state) {
    return redirectAfterIntegrationConnect(request, state, 'strava', 'invalid_state');
  }
  if (!(await connectStateMatchesSession(state))) {
    return redirectAfterIntegrationConnect(request, state, 'strava', 'invalid_state');
  }

  try {
    const token = await exchangeCodeForToken(code);
    const outcome = await persistStravaAccount(state.athleteId, token);
    return redirectAfterIntegrationConnect(request, state, 'strava', outcome);
  } catch (err) {
    console.error(err);
    return redirectAfterIntegrationConnect(request, state, 'strava', 'error');
  }
}
