import { connection } from 'next/server';
import { authorizationServerMetadataHandler, metadataCorsHandler } from '@clerk/mcp-tools/next';

/** Clerk's authorization server metadata, relayed for MCP clients older than RFC 9728 (ADR-167). */
const metadata = authorizationServerMetadataHandler();

export async function GET(): Promise<Response> {
  await connection();
  return metadata();
}

export const OPTIONS = metadataCorsHandler();
