import { NextResponse } from "next/server";
import { createItemSchema } from "@/lib/schemas/register";
import { requireRole } from "@/server/auth";
import { handle, parseId, readJson } from "@/server/http";
import { createItem } from "@/server/riskItems";

/** Adds an empty item; the first one moves the register from open to in_progress. */
export function POST(req: Request, ctx: RouteContext<"/api/cycle-companies/[id]/items">) {
  return handle(async () => {
    const user = await requireRole("risk_manager");
    const id = parseId((await ctx.params).id);
    await readJson(req, createItemSchema, 1024);
    return NextResponse.json(await createItem(user, id), { status: 201 });
  });
}
