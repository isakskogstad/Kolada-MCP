import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { loadConfig } from './config.js';
import { createKoladaApi, type KoladaApi } from './kolada/api.js';
import { registerPrompts } from './prompts.js';
import { registerResources } from './resources.js';
import { registerTools } from './tools/index.js';
import { SERVER_NAME, VERSION } from './version.js';

/** Sent to the client at initialization; most clients pass it on to the model. */
const INSTRUCTIONS = `Kolada innehåller cirka 5 900 nyckeltal för Sveriges 290 kommuner och 21 regioner (skola, vård, omsorg, ekonomi, befolkning m.m.).

Arbetsgång: hitta kommunens ID med search_municipalities och nyckeltalets ID med search_kpis (använd svenska sökord). Hämta sedan värden med get_kpi_data, compare_municipalities, get_kpi_trend eller analyze_kpi_across_municipalities. Gissa aldrig ID:n.

ID-format: nyckeltal "N15033", kommun "0180" (Stockholm), Riket "0000", kommungrupp "G…", enhet "V15E…". Kön: T = totalt, M = män, K = kvinnor.

Ange alltid "Källa: Kolada" när du redovisar data. Statistik som servern räknar ut (medelvärden, korrelationer) är egna beräkningar baserade på Koladas data.`;

let sharedApi: KoladaApi | undefined;

/** One API instance per process, so every connection shares the same cache and rate limit. */
function defaultApi(): KoladaApi {
  sharedApi ??= createKoladaApi(loadConfig());
  return sharedApi;
}

/**
 * Build a fully configured MCP server. It is not connected to any transport yet –
 * see `index.ts` (stdio) and `http.ts` (Streamable HTTP).
 */
export function createServer(options: { api?: KoladaApi } = {}): McpServer {
  const context = { api: options.api ?? defaultApi() };
  const server = new McpServer(
    { name: SERVER_NAME, title: 'Kolada', version: VERSION },
    { instructions: INSTRUCTIONS }
  );

  registerTools(server, context);
  registerResources(server, context);
  registerPrompts(server);

  return server;
}
