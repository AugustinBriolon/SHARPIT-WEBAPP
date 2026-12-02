import { NextResponse } from 'next/server';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import { listConnectedAssistants } from '@sharpit/server/lib/mcp/connected-assistants';

/** The assistants reading the athlete's data through the MCP connector (ADR-167). */
export async function GET() {
  try {
    const assistants = await listConnectedAssistants(await getCurrentAthleteId());
    return NextResponse.json({ apiVersion: 1, assistants });
  } catch (error) {
    console.error('[api/v1/connected-assistants]', error);
    return NextResponse.json({ error: 'read_failed' }, { status: 500 });
  }
}
