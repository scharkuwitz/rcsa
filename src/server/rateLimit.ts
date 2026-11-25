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

/**
 * Memory is bounded by `maxKeys`. When the map is full the order of preference is: drop expired
 * buckets, then drop the oldest bucket that is not blocked yet, and only if every bucket is
 * blocked stop admitting new keys (they get a full-window block: fail closed).
 */
export function createRateLimiter(
  maxFailures: number,
  windowMs: number,
  now: () => number = Date.now,
  maxKeys = 10_000,
): RateLimiter {
  const hits = new Map<string, number[]>();
  let saturated = false;

  function recent(key: string): number[] {
    const cutoff = now() - windowMs;
    const list = (hits.get(key) ?? []).filter((t) => t > cutoff);
    if (list.length) hits.set(key, list);
    else hits.delete(key);
    return list;
  }

  function makeRoom() {
    for (const key of [...hits.keys()]) recent(key);
    for (const [key, list] of hits) {
      if (hits.size <= maxKeys) break;
      if (list.length < maxFailures) hits.delete(key); // Map order: oldest first
    }
    saturated = hits.size > maxKeys;
  }

  return {
    retryAfter(key) {
      if (saturated && !hits.has(key)) {
        makeRoom();
        if (saturated) return Math.ceil(windowMs / 1000);
      }
      const list = recent(key);
      if (list.length < maxFailures) return 0;
      return Math.max(1, Math.ceil((list[0] + windowMs - now()) / 1000));
    },
    fail(key) {
      const list = recent(key);
      list.push(now());
      hits.set(key, list);
      if (hits.size > maxKeys) makeRoom();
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
