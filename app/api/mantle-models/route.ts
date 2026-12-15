import { NextResponse } from "next/server";
import { MANTLE_MODELS } from "@/lib/mantle/models";

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({ default: MANTLE_MODELS[0].id, models: MANTLE_MODELS });
}
