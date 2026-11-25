import { NextResponse } from "next/server";
import { requireRole } from "@/server/auth";
import { getCycle, publishCycle } from "@/server/cycles";
import { assertSameOriginWrite, handle, parseId } from "@/server/http";

/** Draft → open. 400 with every problem when not ready; 409 when not a draft. */
export function POST(req: Request, ctx: RouteContext<"/api/cycles/[id]/publish">) {
  return handle(async () => {
    const user = await requireRole("group_auditor");
    assertSameOriginWrite(req);
    const id = parseId((await ctx.params).id);
    await publishCycle(user, id);
    return NextResponse.json({ cycle: await getCycle(id) });
  });
}
