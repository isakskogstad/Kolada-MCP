import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { afterEach, describe, expect, it } from 'vitest';
import { createHttpApp } from '../src/http.js';

let app: Server | undefined;

async function start(authToken?: string): Promise<string> {
  app = createHttpApp({ port: 0, host: '127.0.0.1', authToken, corsOrigin: '*' });
  await new Promise<void>((resolve) => app?.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(app.address() as AddressInfo).port}`;
}

afterEach(async () => {
  await new Promise((resolve) => (app ? app.close(resolve) : resolve(undefined)));
  app = undefined;
});

const initialize = {
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'test', version: '1.0.0' },
  },
};

const post = (url: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(`${url}/mcp`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      ...headers,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

describe('HTTP server', () => {
  it('serves a real MCP client over Streamable HTTP', async () => {
    const url = await start();
    const client = new Client({ name: 'test-client', version: '1.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${url}/mcp`)));

    expect(client.getServerVersion()?.name).toBe('kolada-mcp-server');
    expect((await client.listTools()).tools).toHaveLength(21);
    expect((await client.listPrompts()).prompts).toHaveLength(6);
    await client.close();
  });

  it('answers health checks', async () => {
    const url = await start();
    const response = await fetch(`${url}/health`);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: 'ok', name: 'kolada-mcp-server' });
  });

  it('answers CORS preflight requests', async () => {
    const url = await start();
    const response = await fetch(`${url}/mcp`, { method: 'OPTIONS' });
    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
  });

  it('rejects non-POST methods, bad JSON and unknown paths', async () => {
    const url = await start();
    expect((await fetch(`${url}/mcp`)).status).toBe(405);
    expect((await post(url, '{not json')).status).toBe(400);
    expect((await fetch(`${url}/nope`)).status).toBe(404);
  });

  it('requires the bearer token when one is configured', async () => {
    const url = await start('secret-token');
    expect((await post(url, initialize)).status).toBe(401);
    expect((await post(url, initialize, { Authorization: 'Bearer wrong-token!' })).status).toBe(
      401
    );

    const ok = await post(url, initialize, { Authorization: 'Bearer secret-token' });
    expect(ok.status).toBe(200);
    expect(
      ((await ok.json()) as { result: { serverInfo: { name: string } } }).result.serverInfo.name
    ).toBe('kolada-mcp-server');
    // Health checks stay open so platforms can probe the service.
    expect((await fetch(`${url}/health`)).status).toBe(200);
  });
});
