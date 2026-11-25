import { NextResponse } from "next/server";
import { z } from "zod";
import { mn } from "@/lib/i18n/mn";
import { SESSION_COOKIE, homePathFor, sessionCookieOptions, signSession } from "@/lib/session";
import { authenticate } from "@/server/auth";
import { HttpError } from "@/server/guards";
import { handle } from "@/server/http";
import { assertSameOrigin } from "@/server/sameOrigin";
import { loginLimiter } from "@/server/rateLimit";

// bcrypt ignores everything after 72 bytes, so longer passwords are rejected, not truncated.
const body = z.object({
  email: z.string().min(1).max(254),
  password: z
    .string()
    .min(1)
    .refine((p) => Buffer.byteLength(p) <= 72),
});

const MAX_BODY_BYTES = 4096;

/** Behind a reverse proxy that sets X-Forwarded-For, set TRUST_PROXY=1 to throttle per client IP. */
function throttleKey(req: Request, email: string): string {
  if (process.env.TRUST_PROXY !== "1") return email;
  const ip = req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
  return `${ip}|${email}`;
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
  const text = await req.text();
  if (Buffer.byteLength(text) > MAX_BODY_BYTES) throw new HttpError(413, "Body too large");
  try {
    return JSON.parse(text);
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
    const key = throttleKey(req, email);
    const wait = loginLimiter.retryAfter(key);
    if (wait > 0) {
      return NextResponse.json(
        { error: "Too many attempts", message: mn.login.tooManyAttempts },
        { status: 429, headers: { "Retry-After": String(wait) } },
      );
    }

    // Count the attempt before the slow credential check, so a burst of concurrent requests
    // cannot all slip under the limit; a successful login resets it.
    loginLimiter.fail(key);
    const user = await authenticate(email, parsed.data.password);
    if (!user) {
      return NextResponse.json(
        { error: "Invalid credentials", message: mn.login.invalidCredentials },
        { status: 401 },
      );
    }
    loginLimiter.reset(key);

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
