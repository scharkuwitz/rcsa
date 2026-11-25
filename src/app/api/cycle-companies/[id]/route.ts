import { NextResponse } from "next/server";
import { requireUser } from "@/server/auth";
import { getRegister } from "@/server/cycleCompanies";
import { handle, parseId } from "@/server/http";

/** One register with its columns, items and reference data (auditors: any; risk manager: own). */
export function GET(_req: Request, ctx: RouteContext<"/api/cycle-companies/[id]">) {
  return handle(async () => {
    const user = await requireUser();
    const id = parseId((await ctx.params).id);
    return NextResponse.json({ register: await getRegister(user, id) });
  });
}
