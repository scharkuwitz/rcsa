import { NextResponse } from "next/server";
import { requireUser } from "@/server/auth";
import { listRegisters } from "@/server/cycleCompanies";
import { handle } from "@/server/http";

/** Registers of published cycles: a risk manager gets only their own company's. */
export function GET() {
  return handle(async () => {
    const user = await requireUser();
    return NextResponse.json({ registers: await listRegisters(user) });
  });
}
