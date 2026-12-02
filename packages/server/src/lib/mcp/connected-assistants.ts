import crypto from 'crypto';
import { clerkClient } from '@clerk/nextjs/server';
import { prisma } from '@sharpit/db/client';
import { decryptSecret, encryptSecret, isEncryptedSecret } from '@sharpit/server/lib/secret-box';

/**
 * The assistants connected to an athlete's data through the MCP connector (ADR-167, amended
 * 2026-12-02). Clerk lists no user's OAuth grants, so SharpIt records each client as it calls,
 * keeping the latest access token sealed — only to revoke the grant at Clerk.
 */

/** A use refreshes the row at most this often, unless the token changed: writes stay rare. */
export const LAST_USED_REFRESH_MS = 5 * 60_000;
const CLIENT_METADATA_TIMEOUT_MS = 2_000;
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

/**
 * Records one tool call and says whether it may run. `revoked` when the athlete removed this
 * assistant in SharpIt and the call still carries the very token SharpIt revoked (a JWT keeps
 * verifying until it expires). Any other token after a revocation is a new consent: Clerk
 * revoked the refresh token, so the old grant cannot mint one.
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
    select: { name: true, lastUsedAt: true, tokenId: true, revokedAt: true },
  });
  if (row?.revokedAt && row.tokenId === tokenId) {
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
    where: { athleteId, revokedAt: null },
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

/**
 * Revokes the assistant's grant at Clerk, then marks the row revoked (hidden, its token refused).
 * `revoke_failed` leaves the row as it was: SharpIt never says access is cut when Clerk refused.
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
  try {
    const app = await findOAuthApplication(row.clientId);
    if (!app || !isEncryptedSecret(row.sealedToken)) {
      console.warn('[connected-assistants] nothing to revoke with', { hasApp: Boolean(app) });
      return 'revoke_failed';
    }
    const client = await clerkClient();
    await client.oauthApplications.revokeToken({
      oauthApplicationId: app.id,
      token: decryptSecret(row.sealedToken),
    });
  } catch (error) {
    const { name, status } = (error ?? {}) as { name?: string; status?: number };
    console.warn('[connected-assistants] Clerk revoke failed', { name, status });
    return 'revoke_failed';
  }
  await prisma.connectedAssistant.update({
    where: { id },
    data: { revokedAt: now, sealedToken: '' },
  });
  return 'revoked';
}
