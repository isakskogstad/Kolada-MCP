import { describe, expect, it, vi } from 'vitest';
import { KoladaClient } from '../src/kolada/client.js';
import { KoladaError } from '../src/utils/errors.js';

const page = (values: unknown[], next_url: string | null = null) =>
  Response.json({ values, count: values.length, next_url, previous_url: null });

function createClient(fetchImpl: typeof fetch, maxRetries = 2) {
  return new KoladaClient({
    baseUrl: 'https://kolada.test/v3',
    timeoutMs: 200,
    maxRetries,
    requestsPerSecond: 1000,
    retryDelayMs: 1,
    fetch: fetchImpl,
  });
}

const requestedUrl = (mock: ReturnType<typeof vi.fn>, call: number) =>
  new URL(String(mock.mock.calls[call]?.[0]));

describe('KoladaClient', () => {
  it('builds the URL from base, path and query parameters', async () => {
    const fetchMock = vi.fn(async () => page([{ id: 'N15033' }]));
    const result = await createClient(fetchMock).getPage('/kpi', {
      title: 'skola',
      skip: undefined,
    });

    expect(result.values).toEqual([{ id: 'N15033' }]);
    const url = requestedUrl(fetchMock, 0);
    expect(url.origin + url.pathname).toBe('https://kolada.test/v3/kpi');
    expect(url.searchParams.get('title')).toBe('skola');
    expect(url.searchParams.has('skip')).toBe(false);
  });

  it('follows next_url until the last page', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(page([1, 2], 'https://kolada.test/v3/kpi?page=2'))
      .mockResolvedValueOnce(page([3, 4], 'https://kolada.test/v3/kpi?page=3'))
      .mockResolvedValueOnce(page([5]));

    expect(await createClient(fetchMock).getAll('/kpi')).toEqual([1, 2, 3, 4, 5]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(requestedUrl(fetchMock, 0).searchParams.get('page')).toBe('1');
    expect(requestedUrl(fetchMock, 2).searchParams.get('page')).toBe('3');
    expect(requestedUrl(fetchMock, 0).searchParams.get('per_page')).toBe('5000');
  });

  it('retries server errors and then succeeds', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('oops', { status: 503 }))
      .mockResolvedValueOnce(page(['ok']));

    expect((await createClient(fetchMock).getPage('/kpi')).values).toEqual(['ok']);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('retries network failures and reports NETWORK_ERROR when they persist', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('fetch failed'));

    const error = await createClient(fetchMock)
      .getPage('/kpi')
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(KoladaError);
    expect((error as KoladaError).code).toBe('NETWORK_ERROR');
    expect(fetchMock).toHaveBeenCalledTimes(3); // 1 attempt + 2 retries
  });

  it('honours Retry-After on 429 and reports RATE_LIMITED when it persists', async () => {
    const fetchMock = vi.fn(
      async () => new Response('slow down', { status: 429, headers: { 'retry-after': '0.001' } })
    );

    const error = await createClient(fetchMock, 1)
      .getPage('/kpi')
      .catch((e: unknown) => e);
    expect((error as KoladaError).code).toBe('RATE_LIMITED');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not retry client errors', async () => {
    const fetchMock = vi.fn(async () => Response.json({ detail: 'bad input' }, { status: 422 }));

    const error = await createClient(fetchMock)
      .getPage('/kpi')
      .catch((e: unknown) => e);
    expect((error as KoladaError).code).toBe('INVALID_INPUT');
    expect((error as KoladaError).message).toContain('bad input');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('rejects responses that are not a Kolada page', async () => {
    const fetchMock = vi.fn(async () => Response.json({ unexpected: true }));

    const error = await createClient(fetchMock)
      .getPage('/kpi')
      .catch((e: unknown) => e);
    expect((error as KoladaError).code).toBe('API_ERROR');
  });

  it('spaces requests according to the rate limit', async () => {
    const fetchMock = vi.fn(async () => page([]));
    const client = new KoladaClient({
      baseUrl: 'https://kolada.test/v3',
      timeoutMs: 200,
      maxRetries: 0,
      requestsPerSecond: 20, // 50 ms apart
      fetch: fetchMock,
    });

    const startedAt = Date.now();
    await Promise.all([client.getPage('/a'), client.getPage('/b'), client.getPage('/c')]);
    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(90);
  });
});
