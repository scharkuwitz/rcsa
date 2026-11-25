import { NextResponse } from "next/server";
import { requireRole } from "@/server/auth";
import { closeCycle, getCycle } from "@/server/cycles";
import { assertSameOriginWrite, handle, parseId } from "@/server/http";

/** Open → closed; every register becomes read-only. 409 for any other status. */
export function POST(req: Request, ctx: RouteContext<"/api/cycles/[id]/close">) {
  return handle(async () => {
    const user = await requireRole("group_auditor");
    assertSameOriginWrite(req);
    const id = parseId((await ctx.params).id);
    await closeCycle(user, id);
    return NextResponse.json({ cycle: await getCycle(id) });
  });
}
