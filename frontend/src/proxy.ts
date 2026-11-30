// Redirects only (Next 16 "proxy", formerly middleware): no session cookie → /login. It does not
// verify the token; the backend does that on every /api call, and pages redirect on its 401.
import { NextResponse, type NextRequest } from "next/server";

export function proxy(req: NextRequest) {
  if (!req.cookies.has("rcsa_session")) {
    return NextResponse.redirect(new URL("/login", req.url));
  }
  return NextResponse.next();
}

export const config = { matcher: ["/", "/auditor/:path*", "/company/:path*"] };
