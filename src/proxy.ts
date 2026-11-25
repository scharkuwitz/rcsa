// Redirects only (Next 16 "proxy", formerly middleware). It trusts the JWT alone, so it only
// handles the signed-out case. Which role may open which area is decided against the current
// database user in AppShell, and API authorization lives in src/server/auth.ts.
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, homePathFor, verifySession } from "@/lib/session";

export async function proxy(req: NextRequest) {
  const { pathname, searchParams } = req.nextUrl;
  const claims = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  const go = (path: string) => NextResponse.redirect(new URL(path, req.url));

  if (!claims) {
    const res = pathname === "/login" ? NextResponse.next() : go("/login");
    // Drop a stale cookie so the browser stops sending it.
    if (req.cookies.has(SESSION_COOKIE)) res.cookies.delete(SESSION_COOKIE);
    return res;
  }

  // AppShell sends users whose account was deactivated or deleted to /login?expired=1. Let them
  // through instead of bouncing them back to a dashboard they cannot use. The cookie is left alone
  // (a link must not be able to sign someone out); the next login replaces it.
  if (pathname === "/login" && searchParams.has("expired")) return NextResponse.next();
  if (pathname === "/" || pathname === "/login") return go(homePathFor(claims.role));
  return NextResponse.next();
}

export const config = { matcher: ["/", "/login", "/auditor/:path*", "/company/:path*"] };
