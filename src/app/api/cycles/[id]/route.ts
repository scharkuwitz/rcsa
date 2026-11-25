import { NextResponse } from "next/server";
import { updateCycleSchema } from "@/lib/schemas/cycles";
import { requireRole } from "@/server/auth";
import { deleteCycle, getCycle, updateCycleInfo } from "@/server/cycles";
import { assertSameOriginWrite, handle, parseId, readJson } from "@/server/http";

type Ctx = RouteContext<"/api/cycles/[id]">;

export function GET(_req: Request, ctx: Ctx) {
  return handle(async () => {
    await requireRole("group_auditor");
    const id = parseId((await ctx.params).id);
    return NextResponse.json({ cycle: await getCycle(id) });
  });
}

/** Basic info. Draft: every field; open: due date and note only; closed: 409. */
export function PATCH(req: Request, ctx: Ctx) {
  return handle(async () => {
    const user = await requireRole("group_auditor");
    const id = parseId((await ctx.params).id);
    const { revision, ...patch } = await readJson(req, updateCycleSchema);
    await updateCycleInfo(user, id, patch, revision);
    return NextResponse.json({ cycle: await getCycle(id) });
  });
}

/** Deletes a draft cycle; any other status is a 409. */
export function DELETE(req: Request, ctx: Ctx) {
  return handle(async () => {
    const user = await requireRole("group_auditor");
    assertSameOriginWrite(req);
    const id = parseId((await ctx.params).id);
    await deleteCycle(user, id);
    return new NextResponse(null, { status: 204 });
  });
}
