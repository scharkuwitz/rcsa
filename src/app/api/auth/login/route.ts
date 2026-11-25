import { NextResponse } from "next/server";
import { z } from "zod";
import { mn } from "@/lib/i18n/mn";
import { SESSION_COOKIE, homePathFor, sessionCookieOptions, signSession } from "@/lib/session";
import { authenticate } from "@/server/auth";
import { HttpError } from "@/server/guards";
import { handle } from "@/server/http";
import { loginLimiter } from "@/server/rateLimit";

// bcrypt ignores everything after 72 bytes, so longer passwords are rejected, not truncated.
const body = z.object({
  email: z.string().min(1).max(254),
  password: z
    .string()
    .min(1)
    .refine((p) => Buffer.byteLength(p) <= 72),
});

function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
}

/** Login CSRF guard: only same-origin JSON requests may start a session. */
function assertSameOriginJson(req: Request) {
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    throw new HttpError(400, "Content-Type must be application/json");
  }
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== new URL(req.url).host) {
    throw new HttpError(403, "Cross-origin request");
  }
}

export function POST(req: Request) {
  return handle(async () => {
    assertSameOriginJson(req);
    const parsed = body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid input", message: mn.login.invalidInput },
        { status: 400 },
      );
    }

    const email = parsed.data.email.trim().toLowerCase();
    const key = `${clientIp(req)}|${email}`;
    const wait = loginLimiter.retryAfter(key);
    if (wait > 0) {
      return NextResponse.json(
        { error: "Too many attempts", message: mn.login.tooManyAttempts },
        { status: 429, headers: { "Retry-After": String(wait) } },
      );
    }

    const user = await authenticate(email, parsed.data.password);
    if (!user) {
      loginLimiter.fail(key);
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
