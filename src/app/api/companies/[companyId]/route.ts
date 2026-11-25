import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { HttpError, assertCompanyAccess, requireUser } from "@/server/auth";
import { handle } from "@/server/http";

/** One company: an auditor may read any, a risk manager only their own. */
export function GET(_req: Request, ctx: RouteContext<"/api/companies/[companyId]">) {
  return handle(async () => {
    const user = await requireUser();
    const { companyId } = await ctx.params;
    // Ids are cuids; anything else (NUL, huge strings) can never match and must not reach SQL.
    if (!/^[\w-]{1,64}$/.test(companyId)) throw new HttpError(404, "Not found");
    assertCompanyAccess(user, companyId); // 403 before the lookup, so ids of others are not probed
    const company = await db.company.findUnique({
      where: { id: companyId },
      select: { id: true, code: true, name: true, shortName: true },
    });
    if (!company) throw new HttpError(404, "Not found");
    return NextResponse.json({ company });
  });
}
