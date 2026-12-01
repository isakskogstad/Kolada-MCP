import { timingSafeEqual } from 'node:crypto';
import {
  createServer as createHttpServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { Config } from './config.js';
import { createServer } from './server.js';
import { logger } from './utils/logger.js';
import { SERVER_NAME, VERSION } from './version.js';

const MAX_BODY_BYTES = 1024 * 1024;

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
}

/** JSON-RPC error without an id, for failures before a request could be processed. */
function sendRpcError(res: ServerResponse, status: number, message: string): void {
  sendJson(res, status, { jsonrpc: '2.0', error: { code: -32000, message }, id: null });
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new Error('Request body too large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function isAuthorized(req: IncomingMessage, token: string | undefined): boolean {
  if (!token) return true;
  const expected = Buffer.from(`Bearer ${token}`);
  const actual = Buffer.from(req.headers.authorization ?? '');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/**
 * HTTP server speaking MCP's Streamable HTTP transport on POST /mcp.
 *
 * It runs stateless: every request gets a fresh MCP server and transport, so there are no
 * sessions to track and any number of instances can sit behind a load balancer. All
 * requests still share one Kolada cache (see `server.ts`).
 */
export function createHttpApp(config: Config['http']): Server {
  return createHttpServer(async (req, res) => {
    const { pathname } = new URL(req.url ?? '/', 'http://localhost');

    res.setHeader('Access-Control-Allow-Origin', config.corsOrigin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, Mcp-Protocol-Version, Mcp-Session-Id'
    );
    if (req.method === 'OPTIONS') {
      res.writeHead(204).end();
      return;
    }

    if (pathname === '/health' && req.method === 'GET') {
      sendJson(res, 200, { status: 'ok', name: SERVER_NAME, version: VERSION });
      return;
    }

    if (pathname === '/' && req.method === 'GET') {
      sendJson(res, 200, {
        name: SERVER_NAME,
        version: VERSION,
        description: 'MCP server for Swedish municipality and regional statistics from Kolada.',
        endpoints: { mcp: 'POST /mcp (Streamable HTTP)', health: 'GET /health' },
        documentation: 'https://github.com/isakskogstad/Kolada-MCP',
      });
      return;
    }

    if (pathname !== '/mcp') {
      sendJson(res, 404, { error: 'Not found' });
      return;
    }

    if (!isAuthorized(req, config.authToken)) {
      res.setHeader('WWW-Authenticate', 'Bearer');
      sendRpcError(res, 401, 'Unauthorized');
      return;
    }

    // Stateless mode has no server-initiated stream (GET) and no sessions to end (DELETE).
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST, OPTIONS');
      sendRpcError(res, 405, 'Method not allowed. Use POST.');
      return;
    }

    let body: unknown;
    try {
      body = await readJsonBody(req);
    } catch {
      sendRpcError(res, 400, 'Invalid JSON body');
      return;
    }

    const server = createServer();
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    res.on('close', () => {
      void transport.close();
      void server.close();
    });

    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, body);
    } catch (error) {
      logger.error('MCP request failed', {
        error: error instanceof Error ? error.message : String(error),
      });
      if (!res.headersSent) sendRpcError(res, 500, 'Internal server error');
    }
  });
}

export function startHttpServer(config: Config['http']): Promise<Server> {
  const app = createHttpApp(config);
  return new Promise((resolve, reject) => {
    app.once('error', reject);
    app.listen(config.port, config.host, () => {
      logger.info('Kolada MCP server listening', {
        transport: 'streamable-http',
        url: `http://${config.host}:${config.port}/mcp`,
        auth: config.authToken ? 'bearer token' : 'none',
        version: VERSION,
      });
      resolve(app);
    });
  });
}
