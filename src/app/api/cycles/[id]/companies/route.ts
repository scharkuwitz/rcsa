import { NextResponse } from "next/server";
import { companiesSchema } from "@/lib/schemas/cycles";
import { requireRole } from "@/server/auth";
import { getCycle, replaceCompanies } from "@/server/cycles";
import { handle, parseId, readJson } from "@/server/http";

/** Companies and their auditors. The set is frozen after publish (409); auditors stay editable. */
export function PUT(req: Request, ctx: RouteContext<"/api/cycles/[id]/companies">) {
  return handle(async () => {
    const user = await requireRole("group_auditor");
    const id = parseId((await ctx.params).id);
    const { companies, revision } = await readJson(req, companiesSchema, 256 * 1024);
    await replaceCompanies(user, id, companies, revision);
    return NextResponse.json({ cycle: await getCycle(id) });
  });
}
