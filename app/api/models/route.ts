import { NextResponse } from "next/server";
import { modelLabel, textModelDefault, textModelsAllowed } from "@/lib/config";

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({
    default: textModelDefault,
    models: textModelsAllowed.map((id) => ({ id, label: modelLabel(id) })),
  });
}
