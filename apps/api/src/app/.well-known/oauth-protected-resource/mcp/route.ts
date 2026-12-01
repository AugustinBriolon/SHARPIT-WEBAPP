import { connection } from 'next/server';
import { metadataCorsHandler, protectedResourceMetadataHandler } from '@clerk/mcp-tools/next';
import { mcpAuthOptions, mcpNotConfigured } from '../../../../lib/mcp/options';

/** RFC 9728 metadata for `/mcp` (ADR-167): where an MCP client signs the athlete in. */
const options = mcpAuthOptions();
const metadata = options ? protectedResourceMetadataHandler(options) : null;

export async function GET(req: Request): Promise<Response> {
  // Request time only: the answer depends on the environment, never baked at build.
  await connection();
  return metadata ? metadata(req) : mcpNotConfigured();
}

export const OPTIONS = metadataCorsHandler();
