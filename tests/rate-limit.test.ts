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
});
