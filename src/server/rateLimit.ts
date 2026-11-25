// Small in-memory limiter for failed logins: per process, so it slows guessing on one instance.
// Behind several instances, move the counters to the database or a shared store.

/** `ticket` is set when the attempt was admitted; hand it back to `release` to refund that attempt. */
export type Reservation = { ok: true; ticket: number } | { ok: false; retryAfter: number };

export interface RateLimiter {
  /**
   * Admits or refuses an attempt for `key` and, when admitted, counts it at once, so concurrent
   * requests cannot all pass the check before any of them finishes.
   */
  reserve(key: string): Reservation;
  /** Refunds exactly that reservation (an attempt that turned out fine or never really ran). */
  release(key: string, ticket: number): void;
}

interface Attempt {
  at: number;
  ticket: number;
}

/**
 * Memory is bounded by `maxKeys`. To admit a new key into a full map: drop expired buckets, then
 * the oldest bucket that is not blocked, never a blocked one. If every bucket is blocked the new
 * key is refused for a full window (fail closed).
 */
export function createRateLimiter(
  maxAttempts: number,
  windowMs: number,
  now: () => number = Date.now,
  maxKeys = 10_000,
): RateLimiter {
  const buckets = new Map<string, Attempt[]>();
  let nextTicket = 1;

  function live(key: string): Attempt[] {
    const cutoff = now() - windowMs;
    const list = (buckets.get(key) ?? []).filter((a) => a.at > cutoff);
    if (list.length) buckets.set(key, list);
    else buckets.delete(key);
    return list;
  }

  function makeRoom(): boolean {
    for (const key of [...buckets.keys()]) live(key);
    if (buckets.size < maxKeys) return true;
    for (const [key, list] of buckets) {
      if (list.length < maxAttempts) {
        buckets.delete(key); // Map order: the oldest unblocked bucket
        return true;
      }
    }
    return false;
  }

  return {
    reserve(key) {
      const list = live(key);
      if (list.length >= maxAttempts) {
        return {
          ok: false,
          retryAfter: Math.max(1, Math.ceil((list[0].at + windowMs - now()) / 1000)),
        };
      }
      if (list.length === 0 && buckets.size >= maxKeys && !makeRoom()) {
        return { ok: false, retryAfter: Math.ceil(windowMs / 1000) };
      }
      const ticket = nextTicket++;
      buckets.set(key, [...list, { at: now(), ticket }]);
      return { ok: true, ticket };
    },
    release(key, ticket) {
      const list = live(key).filter((a) => a.ticket !== ticket);
      if (list.length) buckets.set(key, list);
      else buckets.delete(key);
    },
  };
}

export const loginLimiter = createRateLimiter(10, 15 * 60 * 1000);
/** Per client IP across all emails, only used with TRUST_PROXY=1. */
export const ipLimiter = createRateLimiter(100, 15 * 60 * 1000);

/**
 * Caps how many credential checks (database lookup + bcrypt) run at once in this process, so login
 * traffic for many different accounts cannot starve everything else. Returns a function that
 * frees the slot, or null when the process is at its limit.
 */
export function createConcurrencyGate(max: number): () => (() => void) | null {
  let running = 0;
  return () => {
    if (running >= max) return null;
    running++;
    let freed = false;
    return () => {
      if (!freed) {
        freed = true;
        running--;
      }
    };
  };
}

export const acquireLoginSlot = createConcurrencyGate(8);
