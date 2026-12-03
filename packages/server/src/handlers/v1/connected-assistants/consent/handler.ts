import { NextResponse } from 'next/server';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import { recordAssistantConsent } from '@sharpit/server/lib/mcp/connected-assistants';

const MAX_CLIENT_ID_LENGTH = 512;

/** A Clerk client id, or the https URL of a Client ID Metadata Document. */
export function isValidClientId(value: unknown): value is string {
  if (typeof value !== 'string' || !value || value.length > MAX_CLIENT_ID_LENGTH) {
    return false;
  }
  if (/^[A-Za-z0-9_-]+$/.test(value)) {
    return true;
  }
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * The signed-in athlete opened the consent page for `clientId` (ADR-167): lets an assistant they
 * revoked in SharpIt back in once it calls with the new grant.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { clientId?: unknown } | null;
  if (!isValidClientId(body?.clientId)) {
    return NextResponse.json({ error: 'invalid_client_id' }, { status: 400 });
  }
  try {
    await recordAssistantConsent(await getCurrentAthleteId(), body.clientId);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error('[api/v1/connected-assistants/consent]', (error as Error)?.name);
    return NextResponse.json({ error: 'consent_failed' }, { status: 500 });
  }
}
