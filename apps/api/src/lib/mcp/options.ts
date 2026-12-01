import type { McpAuthOptions } from '@clerk/mcp-tools/next';
import { clerkClient } from '@clerk/nextjs/server';

/**
 * The connector's Clerk OAuth options (ADR-167), shared by `/mcp` and its protected resource
 * metadata. `MCP_RESOURCE_URL` is the exact public URL of `/mcp` — the audience every token
 * must carry. Null when it is unset: the routes then fail closed rather than guess an origin.
 */
export function mcpAuthOptions(resourceUrl = process.env.MCP_RESOURCE_URL) {
  if (!resourceUrl) {
    return null;
  }
  return {
    resourceUrl,
    requiredScopes: ['profile'],
    // Every MCP request needs a token: nothing is listed to a client that has not signed in.
    discoverable: false,
    // Imported here rather than loaded by the library on the first request: one Clerk client.
    clerkClient: () => clerkClient(),
  } satisfies McpAuthOptions;
}

export function mcpNotConfigured(): Response {
  console.error('[mcp] MCP_RESOURCE_URL is not set');
  return Response.json(
    { error: 'MCP connector not configured' },
    { status: 503, headers: { 'Cache-Control': 'no-store' } },
  );
}
