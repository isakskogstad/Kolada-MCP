#!/usr/bin/env node
/** `kolada-mcp-http` – shortcut for `kolada-mcp-server --http`. */
process.argv.push('--http');
await import('./index.js');
