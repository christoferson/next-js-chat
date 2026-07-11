import { NextResponse } from "next/server";

// Unauthenticated by design: ALB target-group health check (spec §8).
export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({ status: "ok" });
}
