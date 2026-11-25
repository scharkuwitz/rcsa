import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireRole } from "@/server/auth";
import { handle } from "@/server/http";

/** Auditor only: all active companies (used later by the cycle wizard). */
export function GET() {
  return handle(async () => {
    await requireRole("group_auditor");
    const companies = await db.company.findMany({
      where: { isActive: true },
      orderBy: { order: "asc" },
      select: { id: true, code: true, name: true, shortName: true },
    });
    return NextResponse.json({ companies });
  });
}
