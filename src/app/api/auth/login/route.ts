import { NextResponse } from "next/server";
import { z } from "zod";
import { mn } from "@/lib/i18n/mn";
import { SESSION_COOKIE, homePathFor, sessionCookieOptions, signSession } from "@/lib/session";
import { authenticate } from "@/server/auth";
import { HttpError } from "@/server/guards";
import { handle } from "@/server/http";
import { assertSameOrigin } from "@/server/sameOrigin";
import { ipLimiter, loginLimiter } from "@/server/rateLimit";

// bcrypt ignores everything after 72 bytes, so longer passwords are rejected, not truncated.
const body = z.object({
  // No whitespace, NUL or second @: NUL would make PostgreSQL fail with a 500.
  email: z
    .string()
    .max(254)
    .regex(/^[^\s\0@]+@[^\s\0@]+$/),
  password: z
    .string()
    .min(1)
    .refine((p) => Buffer.byteLength(p) <= 72),
});

const MAX_BODY_BYTES = 4096;

/**
 * Throttle keys. The account bucket is always per normalized email (10 failures in 15 minutes: a
 * deliberate trade-off, an attacker can briefly lock one account but cannot guess its password).
 * Behind a reverse proxy that appends the real client address to X-Forwarded-For, set
 * TRUST_PROXY=1 to also budget attempts per client IP across emails.
 */
function throttleKeys(req: Request, email: string): { account: string; ip: string | null } {
  if (process.env.TRUST_PROXY !== "1") return { account: email, ip: null };
  const ip = req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
  return { account: email, ip: `ip:${ip}` };
}

/** Login CSRF guard: only same-origin JSON requests may start a session. */
function assertSameOriginJson(req: Request) {
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    throw new HttpError(400, "Content-Type must be application/json");
  }
  assertSameOrigin(req);
}

async function readSmallJson(req: Request): Promise<unknown> {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
    throw new HttpError(413, "Body too large");
  }
  // Count bytes as they arrive, so a body without Content-Length cannot be buffered whole.
  // On overflow we just stop reading (no cancel), so the 413 can still be sent on the socket.
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = req.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      throw new HttpError(413, "Body too large");
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return null;
  }
}

export function POST(req: Request) {
  return handle(async () => {
    assertSameOriginJson(req);
    const parsed = body.safeParse(await readSmallJson(req));
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid input", message: mn.login.invalidInput },
        { status: 400 },
      );
    }

    const email = parsed.data.email.trim().toLowerCase();
    const { account: key, ip: ipKey } = throttleKeys(req, email);
    const wait = Math.max(loginLimiter.retryAfter(key), ipKey ? ipLimiter.retryAfter(ipKey) : 0);
    if (wait > 0) {
      return NextResponse.json(
        { error: "Too many attempts", message: mn.login.tooManyAttempts },
        { status: 429, headers: { "Retry-After": String(wait) } },
      );
    }

    // Count the attempt before the slow credential check, so a burst of concurrent requests
    // cannot all slip under the limit; a successful login resets it.
    loginLimiter.fail(key);
    if (ipKey) ipLimiter.fail(ipKey);
    let user;
    try {
      user = await authenticate(email, parsed.data.password);
    } catch (e) {
      // Infrastructure failure (e.g. the database is down), not a wrong password: give the attempt back.
      loginLimiter.release(key);
      if (ipKey) ipLimiter.release(ipKey);
      throw e;
    }
    if (!user) {
      return NextResponse.json(
        { error: "Invalid credentials", message: mn.login.invalidCredentials },
        { status: 401 },
      );
    }
    loginLimiter.reset(key);
    if (ipKey) ipLimiter.release(ipKey); // a good login must not eat the shared-gateway budget

    const token = await signSession({
      userId: user.id,
      role: user.role,
      companyId: user.companyId,
    });
    const res = NextResponse.json({ user, redirectTo: homePathFor(user.role) });
    res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions);
    return res;
  });
}
