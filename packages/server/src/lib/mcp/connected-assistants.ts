import crypto from 'crypto';
import { clerkClient } from '@clerk/nextjs/server';
import { prisma } from '@sharpit/db/client';
import { clerkFrontendApiOrigin } from '@sharpit/app/lib/security/content-security-policy';
import { decryptSecret, encryptSecret, isEncryptedSecret } from '@sharpit/server/lib/secret-box';

/**
 * The assistants connected to an athlete's data through the MCP connector (ADR-167, amended
 * 2026-12-02). Clerk lists no user's OAuth grants, so SharpIt records each client as it calls,
 * keeping the latest access token sealed — only to revoke the grant at Clerk.
 */

/** A use refreshes the row at most this often, unless the token changed: writes stay rare. */
export const LAST_USED_REFRESH_MS = 5 * 60_000;
const CLIENT_METADATA_TIMEOUT_MS = 2_000;
const CLERK_REVOKE_TIMEOUT_MS = 3_000;
const MAX_NAME_LENGTH = 80;

export type AssistantCall = {
  athleteId: string;
  clientId: string;
  /** The raw OAuth access token of this call. */
  token: string;
  /** Clerk's token id; empty for a JWT without `jti`. */
  tokenId: string;
};

/** Clerk's id for the token, or a hash of it: never the token itself. */
function tokenIdOf(call: AssistantCall): string {
  return call.tokenId || crypto.createHash('sha256').update(call.token).digest('hex').slice(0, 32);
}

/** The Clerk OAuth application behind a client id, if the instance has one. */
async function findOAuthApplication(clientId: string) {
  const client = await clerkClient();
  const { data } = await client.oauthApplications.list({ nameQuery: clientId });
  return data.find((app) => app.clientId === clientId) ?? null;
}

function hostOf(clientId: string): string | null {
  try {
    return new URL(clientId).hostname || null;
  } catch {
    return null;
  }
}

/** `client_name` of a Client ID Metadata Document; https only, short timeout, no redirect. */
async function fetchClientMetadataName(clientId: string): Promise<string | null> {
  if (!clientId.startsWith('https://')) {
    return null;
  }
  const response = await fetch(clientId, {
    redirect: 'error',
    signal: AbortSignal.timeout(CLIENT_METADATA_TIMEOUT_MS),
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    return null;
  }
  const body = (await response.json()) as { client_name?: unknown };
  return typeof body.client_name === 'string' ? body.client_name : null;
}

/** Clerk's application name, else the metadata document's, else the client's host. */
export async function resolveAssistantName(clientId: string): Promise<string> {
  const sources = [
    async () => (await findOAuthApplication(clientId))?.name ?? null,
    () => fetchClientMetadataName(clientId),
  ];
  for (const source of sources) {
    try {
      const name = (await source())?.trim();
      if (name) {
        return name.slice(0, MAX_NAME_LENGTH);
      }
    } catch (error) {
      console.warn('[mcp] assistant name lookup failed', (error as Error)?.name);
    }
  }
  return (hostOf(clientId) ?? clientId).slice(0, MAX_NAME_LENGTH);
}

/** Revoked in SharpIt, and the athlete has not opened the consent page for this client since. */
function isBlocked(row: { revokedAt: Date | null; consentedAt: Date | null }): boolean {
  return Boolean(row.revokedAt) && (!row.consentedAt || row.consentedAt < row.revokedAt!);
}

/**
 * Records one tool call and says whether it may run. `revoked` refuses every call of a client the
 * athlete removed in SharpIt, whatever the token: a refreshed token of the old grant looks like a
 * new one. Only the athlete opening the consent page again (`consentedAt`) lets it back in.
 */
export async function recordAssistantCall(
  call: AssistantCall,
  now = new Date(),
): Promise<'ok' | 'revoked'> {
  if (!call.clientId) {
    return 'ok';
  }
  const tokenId = tokenIdOf(call);
  const where = { athleteId_clientId: { athleteId: call.athleteId, clientId: call.clientId } };
  const row = await prisma.connectedAssistant.findUnique({
    where,
    select: { name: true, lastUsedAt: true, tokenId: true, revokedAt: true, consentedAt: true },
  });
  if (row && isBlocked(row)) {
    return 'revoked';
  }
  const fresh =
    row &&
    !row.revokedAt &&
    row.tokenId === tokenId &&
    now.getTime() - row.lastUsedAt.getTime() < LAST_USED_REFRESH_MS;
  if (fresh && row.name) {
    return 'ok';
  }
  const name = row?.name || (await resolveAssistantName(call.clientId));
  const seen = { name, lastUsedAt: now, sealedToken: encryptSecret(call.token), tokenId };
  await prisma.connectedAssistant.upsert({
    where,
    create: { athleteId: call.athleteId, clientId: call.clientId, firstUsedAt: now, ...seen },
    update: row?.revokedAt ? { ...seen, firstUsedAt: now, revokedAt: null } : seen,
  });
  return 'ok';
}

/**
 * The athlete opened SharpIt's consent page for this client: only the OAuth flow sends them
 * there, so it marks a new consent that a revoked grant's refreshed token never can.
 */
export async function recordAssistantConsent(
  athleteId: string,
  clientId: string,
  now = new Date(),
): Promise<void> {
  await prisma.connectedAssistant.upsert({
    where: { athleteId_clientId: { athleteId, clientId } },
    // Name and token come with the first tool call, as for any new assistant.
    create: { athleteId, clientId, name: '', sealedToken: '', consentedAt: now },
    update: { consentedAt: now },
  });
}

export type ConnectedAssistantView = {
  id: string;
  name: string;
  clientHost: string | null;
  firstUsedAt: string;
  lastUsedAt: string;
};

export async function listConnectedAssistants(
  athleteId: string,
): Promise<ConnectedAssistantView[]> {
  const rows = await prisma.connectedAssistant.findMany({
    // A row made by the consent page alone has no token yet: listed from its first call.
    where: { athleteId, revokedAt: null, tokenId: { not: null } },
    select: { id: true, name: true, clientId: true, firstUsedAt: true, lastUsedAt: true },
    orderBy: { lastUsedAt: 'desc' },
  });
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    clientHost: hostOf(row.clientId),
    firstUsedAt: row.firstUsedAt.toISOString(),
    lastUsedAt: row.lastUsedAt.toISOString(),
  }));
}

/** Clerk's OAuth revocation endpoint (RFC 7009), from the publishable key: no hard-coded host. */
function clerkRevocationEndpoint(): string | null {
  const origin = clerkFrontendApiOrigin(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);
  return origin && `${origin}/oauth/token/revoke`;
}

/**
 * Asks Clerk to revoke the grant, best effort: through the OAuth application when the instance
 * has one, else at the revocation endpoint as the public client (CIMD clients such as claude.ai
 * have no application). A 200 there does not prove the grant died — RFC 7009 answers 200 for an
 * unknown token too — so SharpIt's own block is what cuts access. Logs names and statuses only.
 */
async function revokeAtClerk(clientId: string, sealedToken: string): Promise<void> {
  if (!isEncryptedSecret(sealedToken)) {
    console.warn('[connected-assistants] no token to revoke at Clerk');
    return;
  }
  const token = decryptSecret(sealedToken);
  try {
    const app = await findOAuthApplication(clientId).catch(() => null);
    if (app) {
      const client = await clerkClient();
      await client.oauthApplications.revokeToken({ oauthApplicationId: app.id, token });
      console.info('[connected-assistants] Clerk revoked through the OAuth application');
      return;
    }
    const endpoint = clerkRevocationEndpoint();
    if (!endpoint) {
      console.warn('[connected-assistants] no Clerk revocation endpoint');
      return;
    }
    const response = await fetch(endpoint, {
      method: 'POST',
      body: new URLSearchParams({ token, token_type_hint: 'access_token', client_id: clientId }),
      redirect: 'error',
      signal: AbortSignal.timeout(CLERK_REVOKE_TIMEOUT_MS),
    });
    console.info('[connected-assistants] Clerk revocation endpoint answered', {
      status: response.status,
    });
  } catch (error) {
    const { name, status } = (error ?? {}) as { name?: string; status?: number };
    console.warn('[connected-assistants] Clerk revoke failed', { name, status });
  }
}

/**
 * Revokes the assistant: best effort at Clerk, then the row is marked revoked (hidden, every call
 * of the client refused until the athlete consents again) and its token wiped. `revoke_failed`
 * only when that write fails: SharpIt never says access is cut when it is not.
 */
export async function revokeConnectedAssistant(
  athleteId: string,
  id: string,
  now = new Date(),
): Promise<'revoked' | 'not_found' | 'revoke_failed'> {
  const row = await prisma.connectedAssistant.findFirst({
    where: { id, athleteId, revokedAt: null },
    select: { clientId: true, sealedToken: true },
  });
  if (!row) {
    return 'not_found';
  }
  await revokeAtClerk(row.clientId, row.sealedToken);
  try {
    await prisma.connectedAssistant.update({
      where: { id },
      data: { revokedAt: now, sealedToken: '' },
    });
  } catch (error) {
    console.error('[connected-assistants] marking revoked failed', (error as Error)?.name);
    return 'revoke_failed';
  }
  return 'revoked';
}
