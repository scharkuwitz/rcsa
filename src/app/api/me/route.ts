import { NextResponse } from "next/server";
import { requireUser } from "@/server/auth";
import { handle } from "@/server/http";

export function GET() {
  return handle(async () => NextResponse.json({ user: await requireUser() }));
}
