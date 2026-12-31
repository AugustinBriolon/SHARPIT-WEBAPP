import { describe, expect, it, vi } from 'vitest';
import { createMcpHandler } from 'mcp-handler';
// Imported at collection: the server library's cold import paid inside the test timed it out
// under a loaded pre-push run, even at 60 s.
import { registerAthleteDataTools } from './server';

vi.mock('server-only', () => ({}));

describe('MCP tool registration (ADR-167)', () => {
  it('lists the seven read-only tools with their JSON input schemas', async () => {
    const handler = createMcpHandler(registerAthleteDataTools);
    const response = await handler(
      new Request('http://localhost/mcp', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
      }),
    );
    const text = await response.text();
    const payload = JSON.parse(text.startsWith('{') ? text : text.split('data: ')[1]) as {
      result: {
        tools: Array<{
          name: string;
          inputSchema: { type: string; properties?: Record<string, unknown> };
          annotations: { readOnlyHint: boolean };
        }>;
      };
    };
    const { tools } = payload.result;

    expect(tools.map((tool) => tool.name)).toHaveLength(7);
    expect(tools.every((tool) => tool.annotations.readOnlyHint)).toBe(true);
    expect(tools.every((tool) => tool.inputSchema.type === 'object')).toBe(true);
    expect(
      tools.find((tool) => tool.name === 'list_activities')?.inputSchema.properties,
    ).toHaveProperty('limit');
  });

  it('ends a tool-list subscription at once instead of holding it until the timeout', async () => {
    const protocolVersion = '2026-07-28';
    const handler = createMcpHandler(registerAthleteDataTools);
    const response = await handler(
      new Request('http://localhost/mcp', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          'mcp-protocol-version': protocolVersion,
          'mcp-method': 'subscriptions/listen',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'subscriptions/listen',
          params: {
            notifications: { toolsListChanged: true },
            _meta: {
              'io.modelcontextprotocol/protocolVersion': protocolVersion,
              'io.modelcontextprotocol/clientInfo': { name: 'test', version: '1.0.0' },
              'io.modelcontextprotocol/clientCapabilities': {},
            },
          },
        }),
      }),
    );

    expect(response.status).toBe(200);
    // Resolves only once the server closes the stream.
    expect(await response.text()).toContain('"resultType":"complete"');
  });
});
