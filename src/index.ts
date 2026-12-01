#!/usr/bin/env node
/**
 * Kolada MCP Server – entry point.
 *
 *   kolada-mcp-server           stdio transport (for Claude Desktop, Claude Code, Cursor …)
 *   kolada-mcp-server --http    Streamable HTTP transport on PORT (default 3000)
 */
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { loadConfig } from './config.js';
import { startHttpServer } from './http.js';
import { createServer } from './server.js';
import { logger } from './utils/logger.js';
import { VERSION } from './version.js';

export async function main(argv: string[] = process.argv.slice(2)): Promise<void> {
  if (argv.includes('--version') || argv.includes('-v')) {
    process.stdout.write(`${VERSION}\n`);
    return;
  }

  if (argv.includes('--help') || argv.includes('-h')) {
    process.stdout.write(
      [
        `kolada-mcp-server ${VERSION}`,
        '',
        'Usage:',
        '  kolada-mcp-server           Start with stdio transport (default)',
        '  kolada-mcp-server --http    Start with Streamable HTTP transport',
        '',
        'Environment: PORT, HOST, MCP_AUTH_TOKEN, LOG_LEVEL, KOLADA_RATE_LIMIT, KOLADA_TIMEOUT,',
        '             KOLADA_CACHE_TTL. See https://github.com/isakskogstad/Kolada-MCP',
        '',
      ].join('\n')
    );
    return;
  }

  if (argv.includes('--http') || process.env.MCP_MODE === 'http') {
    await startHttpServer(loadConfig().http);
    return;
  }

  await createServer().connect(new StdioServerTransport());
  logger.info('Kolada MCP server running', { transport: 'stdio', version: VERSION });
}

main().catch((error: unknown) => {
  logger.error('Fatal error', { error: error instanceof Error ? error.message : String(error) });
  process.exit(1);
});
