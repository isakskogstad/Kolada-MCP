/**
 * Small in-memory TTL cache.
 *
 * Stores promises rather than values, so concurrent callers asking for the same key share
 * one request instead of each firing their own. Failed fetches are evicted immediately so
 * the next call retries. Entries expire lazily on access – no background timers.
 */

interface Entry {
  promise: Promise<unknown>;
  expiresAt: number;
}

export class TtlCache {
  private readonly entries = new Map<string, Entry>();

  constructor(private readonly maxEntries = 500) {}

  async getOrFetch<T>(key: string, ttlMs: number, fetcher: () => Promise<T>): Promise<T> {
    const existing = this.entries.get(key);
    if (existing && existing.expiresAt > Date.now()) {
      return existing.promise as Promise<T>;
    }

    const promise = fetcher();
    this.entries.delete(key);
    this.entries.set(key, { promise, expiresAt: Date.now() + ttlMs });
    this.evictOverflow();

    try {
      return await promise;
    } catch (error) {
      if (this.entries.get(key)?.promise === promise) this.entries.delete(key);
      throw error;
    }
  }

  delete(key: string): boolean {
    return this.entries.delete(key);
  }

  clear(): void {
    this.entries.clear();
  }

  get size(): number {
    return this.entries.size;
  }

  /** Drop expired entries first, then the oldest ones, until we are within the limit. */
  private evictOverflow(): void {
    if (this.entries.size <= this.maxEntries) return;
    const now = Date.now();
    for (const [key, entry] of this.entries) {
      if (entry.expiresAt <= now) this.entries.delete(key);
    }
    for (const key of this.entries.keys()) {
      if (this.entries.size <= this.maxEntries) break;
      this.entries.delete(key);
    }
  }
}
