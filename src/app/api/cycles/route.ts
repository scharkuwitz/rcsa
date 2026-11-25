import { NextResponse } from "next/server";
import { createCycleSchema } from "@/lib/schemas/cycles";
import { requireRole } from "@/server/auth";
import { createCycle, listCycles } from "@/server/cycles";
import { handle, readJson } from "@/server/http";

/** Auditor only: every cycle with its status and companies-by-status counts. */
export function GET() {
  return handle(async () => {
    await requireRole("group_auditor");
    return NextResponse.json({ cycles: await listCycles() });
  });
}

/** Auditor only: creates a draft cycle (default columns, current reference version). */
export function POST(req: Request) {
  return handle(async () => {
    const user = await requireRole("group_auditor");
    const body = await readJson(req, createCycleSchema);
    const { id } = await createCycle(user, body);
    return NextResponse.json({ id }, { status: 201 });
  });
}
