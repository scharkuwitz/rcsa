// Redirects only (Next 16 "proxy", formerly middleware). Real authorization lives in
// src/server/auth.ts and the route handlers.
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, homePathFor, verifySession } from "@/lib/session";

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const claims = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  const go = (path: string) => NextResponse.redirect(new URL(path, req.url));

  if (!claims) {
    // Drop a stale cookie so the browser stops sending it.
    const res = pathname === "/login" ? NextResponse.next() : go("/login");
    if (req.cookies.has(SESSION_COOKIE)) res.cookies.delete(SESSION_COOKIE);
    return res;
  }

  const home = homePathFor(claims.role);
  if (pathname === "/" || pathname === "/login") return go(home);
  if (pathname.startsWith("/auditor") && claims.role !== "group_auditor") return go(home);
  if (pathname.startsWith("/company") && claims.role !== "risk_manager") return go(home);
  return NextResponse.next();
}

export const config = { matcher: ["/", "/login", "/auditor/:path*", "/company/:path*"] };
