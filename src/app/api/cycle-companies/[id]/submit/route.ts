import { NextResponse } from "next/server";
import { requireRole } from "@/server/auth";
import { getRegister, submitRegister } from "@/server/cycleCompanies";
import { assertSameOriginWrite, handle, parseId } from "@/server/http";

/** in_progress → sent. 400 lists every unmet rule; 409 when already sent or the cycle is closed. */
export function POST(req: Request, ctx: RouteContext<"/api/cycle-companies/[id]/submit">) {
  return handle(async () => {
    const user = await requireRole("risk_manager");
    assertSameOriginWrite(req);
    const id = parseId((await ctx.params).id);
    await submitRegister(user, id);
    return NextResponse.json({ register: await getRegister(user, id) });
  });
}
