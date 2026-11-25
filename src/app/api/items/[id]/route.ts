import { NextResponse } from "next/server";
import { ITEM_BODY_MAX, itemPatchSchema } from "@/lib/schemas/register";
import { requireRole } from "@/server/auth";
import { assertSameOriginWrite, handle, parseId, readJson } from "@/server/http";
import { deleteItem, updateItem } from "@/server/riskItems";

type Ctx = RouteContext<"/api/items/[id]">;

/** Autosave of changed fields; returns the item with its server-computed score. */
export function PATCH(req: Request, ctx: Ctx) {
  return handle(async () => {
    const user = await requireRole("risk_manager");
    const id = parseId((await ctx.params).id);
    const { updatedAt, ...patch } = await readJson(req, itemPatchSchema, ITEM_BODY_MAX);
    return NextResponse.json({ item: await updateItem(user, id, patch, updatedAt) });
  });
}

export function DELETE(req: Request, ctx: Ctx) {
  return handle(async () => {
    const user = await requireRole("risk_manager");
    assertSameOriginWrite(req);
    const id = parseId((await ctx.params).id);
    await deleteItem(user, id);
    return new NextResponse(null, { status: 204 });
  });
}
