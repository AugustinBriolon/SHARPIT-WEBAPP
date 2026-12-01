import { connection } from 'next/server';
import { withClerkMcpAuth } from '@clerk/mcp-tools/next';
import { createMcpHandler } from 'mcp-handler';
import { mcpAuthOptions, mcpNotConfigured } from '../../lib/mcp/options';
import { registerAthleteDataTools } from '../../lib/mcp/server';

/**
 * The athlete's read-only MCP connector (ADR-167): stateless Streamable HTTP, every request
 * carrying a Clerk OAuth access token whose audience is this URL. The proxy lets it through
 * untouched; `withClerkMcpAuth` answers a missing or rejected token with the 401 challenge.
 */
export const maxDuration = 60;

const options = mcpAuthOptions();
const mcp =
  options &&
  withClerkMcpAuth(
    createMcpHandler(registerAthleteDataTools, {
      serverInfo: { name: 'sharpit', version: '1.0.0' },
    }),
    options,
  );

async function handler(req: Request): Promise<Response> {
  // Request time only: never a response baked at build.
  await connection();
  return mcp ? mcp(req) : mcpNotConfigured();
}

export { handler as GET, handler as POST, handler as DELETE };
