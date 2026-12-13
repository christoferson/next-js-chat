import { NextResponse } from "next/server";
import { textModelDefault, textModelsAllowed } from "@/lib/config";
import { specFor } from "@/lib/models";

export const dynamic = "force-dynamic";

// Allowed text models with their inference settings (lib/models.ts) for the model
// picker and the settings drawer.
export function GET() {
  return NextResponse.json({
    default: textModelDefault,
    models: textModelsAllowed.map(specFor),
  });
}
