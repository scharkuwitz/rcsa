import { describe, expect, it } from "vitest";
import { createConcurrencyGate, createRateLimiter, type Reservation } from "@/server/rateLimit";

function setup(max = 3, windowMs = 1000, maxKeys = 10_000) {
  let t = 0;
  const limiter = createRateLimiter(max, windowMs, () => t, maxKeys);
  return { limiter, advance: (ms: number) => (t += ms) };
}

const ok = (r: Reservation) => r.ok;

describe("createRateLimiter", () => {
  it("admits attempts up to the limit, then refuses with a retry time", () => {
    const { limiter } = setup();
    for (let i = 0; i < 3; i++) expect(ok(limiter.reserve("k"))).toBe(true);
    const r = limiter.reserve("k");
    expect(r).toEqual({ ok: false, retryAfter: 1 });
  });

  it("counts a reservation at once, so overlapping requests cannot all pass", () => {
    const { limiter } = setup(2);
    const results = [limiter.reserve("k"), limiter.reserve("k"), limiter.reserve("k")];
    expect(results.map(ok)).toEqual([true, true, false]);
  });

  it("keeps keys apart", () => {
    const { limiter } = setup(1);
    limiter.reserve("a");
    expect(ok(limiter.reserve("a"))).toBe(false);
    expect(ok(limiter.reserve("b"))).toBe(true);
  });

  it("admits again once the window has passed", () => {
    const { limiter, advance } = setup(2, 1000);
    limiter.reserve("k");
    limiter.reserve("k");
    expect(ok(limiter.reserve("k"))).toBe(false);
    advance(1001);
    expect(ok(limiter.reserve("k"))).toBe(true);
  });

  it("release refunds exactly the given reservation, not the newest one", () => {
    const { limiter, advance } = setup(2, 1000);
    const first = limiter.reserve("k");
    advance(400);
    limiter.reserve("k"); // a later, overlapping attempt
    if (!first.ok) throw new Error("expected an admitted first attempt");
    limiter.release("k", first.ticket);
    expect(ok(limiter.reserve("k"))).toBe(true); // one slot is free again
    expect(ok(limiter.reserve("k"))).toBe(false); // but the later attempt still counts
    advance(700); // the refunded (oldest) one would have expired by now; the others have not
    expect(ok(limiter.reserve("k"))).toBe(false);
    limiter.release("k", 9999); // unknown ticket: harmless
  });

  it("when full, drops expired then the oldest unblocked bucket, but never a blocked one", () => {
    const { limiter, advance } = setup(2, 1000, 2);
    limiter.reserve("blocked");
    limiter.reserve("blocked");
    advance(10);
    limiter.reserve("a"); // a is unblocked (1 of 2)
    advance(10);
    expect(ok(limiter.reserve("b"))).toBe(true); // full: a is evicted, "blocked" stays
    expect(ok(limiter.reserve("blocked"))).toBe(false);
  });

  it("fails closed for new keys while every bucket is blocked, and recovers on expiry", () => {
    const { limiter, advance } = setup(1, 1000, 2);
    limiter.reserve("x");
    limiter.reserve("y");
    expect(limiter.reserve("newcomer")).toEqual({ ok: false, retryAfter: 1 });
    expect(ok(limiter.reserve("x"))).toBe(false);
    advance(2000);
    expect(ok(limiter.reserve("newcomer"))).toBe(true);
  });

  it("admits a new key into a full map with a higher limit and keeps the newcomer tracked", () => {
    const { limiter } = setup(3, 1000, 2);
    limiter.reserve("a");
    limiter.reserve("b");
    limiter.reserve("c"); // evicts a
    expect(ok(limiter.reserve("c"))).toBe(true);
    expect(ok(limiter.reserve("c"))).toBe(true);
    expect(ok(limiter.reserve("c"))).toBe(false); // c really accumulated its attempts
  });
});

describe("createConcurrencyGate", () => {
  it("hands out at most `max` slots and frees them once", () => {
    const acquire = createConcurrencyGate(2);
    const a = acquire();
    const b = acquire();
    expect(a && b).toBeTruthy();
    expect(acquire()).toBeNull();
    a!();
    a!(); // freeing twice must not free a second slot
    expect(acquire()).not.toBeNull();
    expect(acquire()).toBeNull();
  });
});
