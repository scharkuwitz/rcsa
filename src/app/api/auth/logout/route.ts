import { NextResponse } from "next/server";
import { SESSION_COOKIE, sessionCookieOptions } from "@/lib/session";
import { handle } from "@/server/http";
import { assertSameOrigin } from "@/server/sameOrigin";

export function POST(req: Request) {
  return handle(async () => {
    assertSameOrigin(req);
    const res = NextResponse.json({ ok: true });
    res.cookies.set(SESSION_COOKIE, "", { ...sessionCookieOptions, maxAge: 0 });
    return res;
  });
}
