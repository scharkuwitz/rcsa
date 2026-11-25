import { NextResponse } from "next/server";
import { columnsSchema } from "@/lib/schemas/cycles";
import { requireRole } from "@/server/auth";
import { getCycle, replaceColumns } from "@/server/cycles";
import { handle, parseId, readJson } from "@/server/http";

/** Replaces the column list (order = position). Draft only, otherwise 409. */
export function PUT(req: Request, ctx: RouteContext<"/api/cycles/[id]/columns">) {
  return handle(async () => {
    const user = await requireRole("group_auditor");
    const id = parseId((await ctx.params).id);
    const { columns, revision } = await readJson(req, columnsSchema, 2 * 1024 * 1024);
    await replaceColumns(user, id, columns, revision);
    return NextResponse.json({ cycle: await getCycle(id) });
  });
}
