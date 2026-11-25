import { describe, expect, it } from "vitest";
import { createRateLimiter } from "@/server/rateLimit";

function setup(max = 3, windowMs = 1000) {
  let t = 0;
  const limiter = createRateLimiter(max, windowMs, () => t);
  return { limiter, advance: (ms: number) => (t += ms) };
}

describe("createRateLimiter", () => {
  it("allows failures up to the limit, then blocks with a retry time", () => {
    const { limiter } = setup();
    for (let i = 0; i < 3; i++) {
      expect(limiter.retryAfter("k")).toBe(0);
      limiter.fail("k");
    }
    expect(limiter.retryAfter("k")).toBe(1);
  });

  it("keeps keys apart", () => {
    const { limiter } = setup(1);
    limiter.fail("a");
    expect(limiter.retryAfter("a")).toBeGreaterThan(0);
    expect(limiter.retryAfter("b")).toBe(0);
  });

  it("unblocks once the window has passed", () => {
    const { limiter, advance } = setup(2, 1000);
    limiter.fail("k");
    limiter.fail("k");
    expect(limiter.retryAfter("k")).toBeGreaterThan(0);
    advance(1001);
    expect(limiter.retryAfter("k")).toBe(0);
  });

  it("reset clears the failures", () => {
    const { limiter } = setup(1);
    limiter.fail("k");
    limiter.reset("k");
    expect(limiter.retryAfter("k")).toBe(0);
  });

  it("evicts expired buckets, and never drops a live bucket when the map is full", () => {
    let t = 0;
    const limiter = createRateLimiter(1, 1000, () => t, 2);
    limiter.fail("a");
    limiter.fail("b");
    t = 2000; // a and b expired
    limiter.fail("c");
    limiter.fail("d");
    expect(limiter.retryAfter("c")).toBeGreaterThan(0);
    expect(limiter.retryAfter("d")).toBeGreaterThan(0);
    limiter.fail("e"); // full of live buckets: e is not tracked, c and d keep their blocks
    expect(limiter.retryAfter("c")).toBeGreaterThan(0);
    expect(limiter.retryAfter("d")).toBeGreaterThan(0);
    expect(limiter.retryAfter("e")).toBe(0);
  });

  it("release gives back one reserved attempt", () => {
    const { limiter } = setup(2);
    limiter.fail("k");
    limiter.fail("k");
    expect(limiter.retryAfter("k")).toBeGreaterThan(0);
    limiter.release("k");
    expect(limiter.retryAfter("k")).toBe(0);
    limiter.release("k");
    limiter.release("k"); // releasing an empty bucket is harmless
    expect(limiter.retryAfter("k")).toBe(0);
  });
});
