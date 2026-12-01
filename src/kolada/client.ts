import { KoladaError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import type { Page } from './types.js';

export interface KoladaClientOptions {
  baseUrl: string;
  timeoutMs: number;
  maxRetries: number;
  requestsPerSecond: number;
  /** Base delay for exponential backoff. Lowered in tests. */
  retryDelayMs?: number;
  /** Injectable for tests. Defaults to the global fetch. */
  fetch?: typeof fetch;
}

export type QueryParams = Record<string, string | number | undefined>;

const MAX_PER_PAGE = 5000;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Thin HTTP client for the Kolada API: rate limiting, retries with backoff, timeouts and
 * pagination. It knows nothing about KPIs or municipalities – see `api.ts` for that.
 */
export class KoladaClient {
  private readonly fetchImpl: typeof fetch;
  private readonly minIntervalMs: number;
  private readonly retryDelayMs: number;
  private nextSlot = 0;

  constructor(private readonly options: KoladaClientOptions) {
    this.fetchImpl = options.fetch ?? fetch;
    this.minIntervalMs = 1000 / options.requestsPerSecond;
    this.retryDelayMs = options.retryDelayMs ?? 500;
  }

  /** Fetch a single page. */
  async getPage<T>(path: string, params: QueryParams = {}): Promise<Page<T>> {
    const url = new URL(this.options.baseUrl + path);
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }

    for (let attempt = 0; ; attempt++) {
      await this.throttle();
      const outcome = await this.attempt<T>(url);
      if ('page' in outcome) return outcome.page;
      if (!outcome.retryable || attempt >= this.options.maxRetries) throw outcome.error;

      const delay = outcome.retryAfterMs ?? this.retryDelayMs * 2 ** attempt;
      logger.warn('Retrying Kolada request', { url: url.href, attempt: attempt + 1, delay });
      await sleep(delay);
    }
  }

  /**
   * Fetch every page of a list endpoint and return all values.
   * Kolada signals more pages with a non-null `next_url`.
   */
  async getAll<T>(path: string, params: QueryParams = {}, maxPages = 50): Promise<T[]> {
    const all: T[] = [];
    for (let page = 1; page <= maxPages; page++) {
      const result = await this.getPage<T>(path, { ...params, per_page: MAX_PER_PAGE, page });
      all.push(...result.values);
      if (!result.next_url) return all;
    }
    logger.warn('Stopped paginating at page limit', { path, maxPages, fetched: all.length });
    return all;
  }

  /** Space request starts evenly so we never exceed the configured rate. */
  private async throttle(): Promise<void> {
    const now = Date.now();
    const wait = Math.max(0, this.nextSlot - now);
    this.nextSlot = Math.max(now, this.nextSlot) + this.minIntervalMs;
    if (wait > 0) await sleep(wait);
  }

  private async attempt<T>(
    url: URL
  ): Promise<
    { page: Page<T> } | { error: KoladaError; retryable: boolean; retryAfterMs?: number }
  > {
    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(this.options.timeoutMs),
      });
    } catch (cause) {
      const timedOut = cause instanceof Error && cause.name === 'TimeoutError';
      return {
        retryable: true,
        error: new KoladaError(
          'NETWORK_ERROR',
          timedOut
            ? `Kolada API svarade inte inom ${this.options.timeoutMs} ms.`
            : `Kunde inte nå Kolada API: ${cause instanceof Error ? cause.message : String(cause)}`,
          'Försök igen om en stund. Kolada API kan vara tillfälligt otillgängligt.'
        ),
      };
    }

    if (response.ok) {
      const body = (await response.json().catch(() => null)) as Page<T> | null;
      if (!body || !Array.isArray(body.values)) {
        return {
          retryable: false,
          error: new KoladaError('API_ERROR', 'Oväntat svarsformat från Kolada API.'),
        };
      }
      return { page: body };
    }

    // Drain the body so the connection can be reused.
    const detail = (await response.text().catch(() => '')).slice(0, 300);

    if (response.status === 429) {
      const retryAfter = Number(response.headers.get('retry-after'));
      return {
        retryable: true,
        retryAfterMs: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : undefined,
        error: new KoladaError(
          'RATE_LIMITED',
          'Kolada API begränsar antalet anrop just nu.',
          'Vänta en stund och försök igen.'
        ),
      };
    }

    if (response.status >= 500) {
      return {
        retryable: true,
        error: new KoladaError(
          'API_ERROR',
          `Kolada API returnerade ett serverfel (HTTP ${response.status}).`,
          'Försök igen om en stund.'
        ),
      };
    }

    return {
      retryable: false,
      error: new KoladaError(
        response.status === 422 ? 'INVALID_INPUT' : 'API_ERROR',
        `Kolada API avvisade anropet (HTTP ${response.status}): ${detail}`
      ),
    };
  }
}
