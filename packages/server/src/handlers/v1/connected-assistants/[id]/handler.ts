import { NextResponse } from 'next/server';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import { revokeConnectedAssistant } from '@sharpit/server/lib/mcp/connected-assistants';

type RouteContext = { params: Promise<{ id: string }> };

/**
 * Cuts one assistant's access: best effort at Clerk, enforced by the MCP (ADR-167). 502
 * `revoke_failed` only when SharpIt could not record it: the athlete is told to remove the
 * connector in the assistant too.
 */
export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const outcome = await revokeConnectedAssistant(await getCurrentAthleteId(), id);
    if (outcome === 'not_found') {
      return NextResponse.json({ error: 'not_found' }, { status: 404 });
    }
    if (outcome === 'revoke_failed') {
      return NextResponse.json({ error: 'revoke_failed' }, { status: 502 });
    }
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error('[api/v1/connected-assistants/[id]]', error);
    return NextResponse.json({ error: 'revoke_failed' }, { status: 500 });
  }
}
