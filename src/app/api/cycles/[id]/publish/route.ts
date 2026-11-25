import { NextResponse } from "next/server";
import { publishSchema } from "@/lib/schemas/cycles";
import { requireRole } from "@/server/auth";
import { getCycle, publishCycle } from "@/server/cycles";
import { handle, parseId, readJson } from "@/server/http";

/**
 * Draft → open. 400 with every problem when not ready; 409 when not a draft or when the
 * configuration changed after the auditor loaded it (the body names that revision).
 */
export function POST(req: Request, ctx: RouteContext<"/api/cycles/[id]/publish">) {
  return handle(async () => {
    const user = await requireRole("group_auditor");
    const id = parseId((await ctx.params).id);
    const { revision } = await readJson(req, publishSchema);
    await publishCycle(user, id, revision);
    return NextResponse.json({ cycle: await getCycle(id) });
  });
}
