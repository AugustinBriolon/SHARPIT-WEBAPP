import { isClerkAuthInfo } from '@clerk/mcp-tools/next';
import type { CallToolResult, McpServer, ServerContext } from '@modelcontextprotocol/server';
import { findActiveAthleteIdForClerkUser } from '@sharpit/server/lib/auth/current-athlete';
import { checkRateLimit, rateLimiters } from '@sharpit/server/lib/rate-limit';
import { recordAssistantCall } from '@sharpit/server/lib/mcp/connected-assistants';
import {
  ATHLETE_DATA_TOOLS,
  type AthleteDataTool,
} from '@sharpit/server/lib/mcp/athlete-data-tools';

function errorResult(message: string): CallToolResult {
  return { content: [{ type: 'text', text: message }], isError: true };
}

/** The athlete behind the verified token, or the error the assistant shows instead. */
async function athleteFor(ctx: ServerContext): Promise<string | CallToolResult> {
  const authInfo = ctx.http?.authInfo;
  if (!isClerkAuthInfo(authInfo)) {
    return errorResult('Not signed in to SharpIt.');
  }
  const { userId } = authInfo.extra;
  // Same flooding backstop as every authenticated API call, per Clerk user.
  const limit = await checkRateLimit(rateLimiters.apiGeneral, userId, { failClosed: true });
  if (!limit.ok) {
    return errorResult('Too many requests to SharpIt, try again in a minute.');
  }
  const athleteId = await findActiveAthleteIdForClerkUser(userId);
  if (!athleteId) {
    return errorResult('No SharpIt athlete for this account. Open the SharpIt app first.');
  }
  const use = await recordUse({
    athleteId,
    clientId: authInfo.clientId,
    token: authInfo.token,
    tokenId: authInfo.extra.auth?.id ?? '',
  });
  return use === 'revoked'
    ? errorResult(
        'Access to SharpIt was removed. Remove and add the SharpIt connector again in your assistant to reconnect.',
      )
    : athleteId;
}

/**
 * Lists the assistant for the athlete to see and revoke, and refuses a client they revoked. A
 * failed read or write never fails the call: the tools read the same database, so an outage
 * stops them anyway.
 */
async function recordUse(
  call: Parameters<typeof recordAssistantCall>[0],
): Promise<'ok' | 'revoked'> {
  try {
    return await recordAssistantCall(call);
  } catch (error) {
    console.error('[mcp] recording the assistant failed', (error as Error)?.name);
    return 'ok';
  }
}

export async function callAthleteDataTool(
  tool: AthleteDataTool,
  args: unknown,
  ctx: ServerContext,
): Promise<CallToolResult> {
  const startedAt = Date.now();
  let outcome = 'ok';
  try {
    const athlete = await athleteFor(ctx);
    if (typeof athlete !== 'string') {
      outcome = 'refused';
      return athlete;
    }
    const result = await tool.run(athlete, args);
    return { content: [{ type: 'text', text: JSON.stringify(result) }] };
  } catch (error) {
    outcome = 'error';
    console.error(`[mcp] ${tool.name}`, error);
    return errorResult(`SharpIt could not read this data (${tool.name}).`);
  } finally {
    // Tool name and latency only: no athlete id, no argument, no answer.
    console.info(`[mcp] ${tool.name} ${outcome} ${Date.now() - startedAt}ms`);
  }
}

/** Registers every read-only athlete data tool (ADR-167) on an MCP server. */
export function registerAthleteDataTools(server: McpServer): void {
  // The list never changes while the server runs. Saying so ends a client's subscription to it
  // at once; otherwise the stream stays open until the function times out.
  server.server.registerCapabilities({ tools: { listChanged: false } });
  for (const tool of ATHLETE_DATA_TOOLS) {
    server.registerTool(
      tool.name,
      {
        description: tool.description,
        inputSchema: tool.inputSchema,
        annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      },
      (args, ctx) => callAthleteDataTool(tool, args, ctx),
    );
  }
}
