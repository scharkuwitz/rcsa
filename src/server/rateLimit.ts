// Small in-memory limiter for failed logins: per process, so it slows guessing on one instance.
// Behind several instances, move the counters to the database or a shared store.
export interface RateLimiter {
  /** Seconds until a retry is allowed, or 0 when the key is not blocked. */
  retryAfter(key: string): number;
  fail(key: string): void;
  /** Gives back the most recent failure (used when a reserved attempt turned out fine). */
  release(key: string): void;
  reset(key: string): void;
}

export function createRateLimiter(
  maxFailures: number,
  windowMs: number,
  now: () => number = Date.now,
  maxKeys = 10_000,
): RateLimiter {
  const hits = new Map<string, number[]>();

  function recent(key: string): number[] {
    const cutoff = now() - windowMs;
    const list = (hits.get(key) ?? []).filter((t) => t > cutoff);
    if (list.length) hits.set(key, list);
    else hits.delete(key);
    return list;
  }

  /** Drops buckets whose window has passed. */
  function evict() {
    for (const key of [...hits.keys()]) recent(key);
  }

  return {
    retryAfter(key) {
      const list = recent(key);
      if (list.length < maxFailures) return 0;
      return Math.max(1, Math.ceil((list[0] + windowMs - now()) / 1000));
    },
    fail(key) {
      const list = recent(key);
      list.push(now());
      const isNew = !hits.has(key);
      hits.set(key, list);
      if (hits.size > maxKeys) {
        evict();
        // Still full of live buckets: keep those (they hold real blocks) and do not track the
        // newcomer, so memory stays bounded and no active limit is forgotten.
        if (hits.size > maxKeys && isNew) hits.delete(key);
      }
    },
    release(key) {
      const list = recent(key);
      list.pop();
      if (list.length) hits.set(key, list);
      else hits.delete(key);
    },
    reset(key) {
      hits.delete(key);
    },
  };
}

export const loginLimiter = createRateLimiter(10, 15 * 60 * 1000);
/** Per client IP across all emails, only used with TRUST_PROXY=1. */
export const ipLimiter = createRateLimiter(100, 15 * 60 * 1000);
