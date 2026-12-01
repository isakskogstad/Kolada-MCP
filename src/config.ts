/**
 * Runtime configuration, read once from environment variables.
 * Every setting has a sensible default – the server runs with no configuration at all.
 */

function intFromEnv(name: string, fallback: number, min = 1): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= min ? parsed : fallback;
}

export interface Config {
  /** Base URL of the Kolada API, without trailing slash. */
  baseUrl: string;
  /** Max requests per second sent to Kolada. */
  requestsPerSecond: number;
  /** Per-request timeout in milliseconds. */
  timeoutMs: number;
  /** Number of retries for network errors, 429 and 5xx responses. */
  maxRetries: number;
  /** TTL for cached catalogs (KPIs, municipalities, units), in milliseconds. */
  catalogTtlMs: number;
  /** TTL for cached data responses, in milliseconds. */
  dataTtlMs: number;
  http: {
    port: number;
    host: string;
    authToken: string | undefined;
    corsOrigin: string;
  };
}

export function loadConfig(): Config {
  return {
    baseUrl: (process.env.KOLADA_API_BASE_URL || 'https://api.kolada.se/v3').replace(/\/+$/, ''),
    requestsPerSecond: intFromEnv('KOLADA_RATE_LIMIT', 5),
    timeoutMs: intFromEnv('KOLADA_TIMEOUT', 30_000),
    maxRetries: 3,
    catalogTtlMs: intFromEnv('KOLADA_CACHE_TTL', 86_400) * 1000,
    dataTtlMs: 5 * 60 * 1000,
    http: {
      port: intFromEnv('PORT', 3000, 0),
      host: process.env.HOST || '127.0.0.1',
      authToken: process.env.MCP_AUTH_TOKEN || undefined,
      corsOrigin: process.env.MCP_CORS_ORIGIN || '*',
    },
  };
}
