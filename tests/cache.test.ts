import { afterEach, describe, expect, it, vi } from 'vitest';
import { TtlCache } from '../src/utils/cache.js';

describe('TtlCache', () => {
  afterEach(() => vi.useRealTimers());

  it('fetches once and serves later calls from cache', async () => {
    const cache = new TtlCache();
    const fetcher = vi.fn(async () => 'value');
    expect(await cache.getOrFetch('key', 1000, fetcher)).toBe('value');
    expect(await cache.getOrFetch('key', 1000, fetcher)).toBe('value');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('shares one in-flight request between concurrent callers', async () => {
    const cache = new TtlCache();
    const fetcher = vi.fn(
      () => new Promise<number>((resolve) => setTimeout(() => resolve(42), 10))
    );
    const results = await Promise.all([
      cache.getOrFetch('key', 1000, fetcher),
      cache.getOrFetch('key', 1000, fetcher),
      cache.getOrFetch('key', 1000, fetcher),
    ]);
    expect(results).toEqual([42, 42, 42]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('refetches after the TTL has passed', async () => {
    vi.useFakeTimers();
    const cache = new TtlCache();
    const fetcher = vi.fn(async () => 'value');
    await cache.getOrFetch('key', 1000, fetcher);
    vi.advanceTimersByTime(1001);
    await cache.getOrFetch('key', 1000, fetcher);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('does not cache failures', async () => {
    const cache = new TtlCache();
    const fetcher = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce('recovered');
    await expect(cache.getOrFetch('key', 1000, fetcher)).rejects.toThrow('boom');
    expect(await cache.getOrFetch('key', 1000, fetcher)).toBe('recovered');
  });

  it('evicts the oldest entries beyond the size limit', async () => {
    const cache = new TtlCache(2);
    await cache.getOrFetch('a', 1000, async () => 1);
    await cache.getOrFetch('b', 1000, async () => 2);
    await cache.getOrFetch('c', 1000, async () => 3);
    expect(cache.size).toBe(2);

    const refetch = vi.fn(async () => 1);
    await cache.getOrFetch('a', 1000, refetch);
    expect(refetch).toHaveBeenCalledTimes(1);
  });
});
