import { NextResponse } from "next/server";
import { z } from "zod";
import { mn } from "@/lib/i18n/mn";
import { SESSION_COOKIE, homePathFor, sessionCookieOptions, signSession } from "@/lib/session";
import { authenticate } from "@/server/auth";
import { handle } from "@/server/http";

const body = z.object({ email: z.string().min(1).max(254), password: z.string().min(1).max(200) });

export function POST(req: Request) {
  return handle(async () => {
    const parsed = body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid input", message: mn.login.invalidInput },
        { status: 400 },
      );
    }
    const user = await authenticate(parsed.data.email, parsed.data.password);
    if (!user) {
      return NextResponse.json(
        { error: "Invalid credentials", message: mn.login.invalidCredentials },
        { status: 401 },
      );
    }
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
