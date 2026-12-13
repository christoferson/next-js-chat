// Server-side configuration from env (spec §6). Never import from client components.
import { TEXT_MODELS } from "./models";

export const awsRegion = process.env.AWS_REGION || "us-east-1";

// Text model catalog (IDs + per-model inference settings) lives in lib/models.ts.
export const textModelDefault =
  process.env.BEDROCK_TEXT_MODEL_DEFAULT || TEXT_MODELS[0].id;

export const textModelsAllowed: string[] = process.env.BEDROCK_TEXT_MODELS_ALLOWED
  ? process.env.BEDROCK_TEXT_MODELS_ALLOWED.split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  : TEXT_MODELS.map((m) => m.id);

export const voiceModelId =
  process.env.BEDROCK_VOICE_MODEL_ID || "amazon.nova-2-5-sonic";

export const defaultSystemPrompt =
  process.env.DEFAULT_SYSTEM_PROMPT ||
  "You are a helpful general-purpose assistant.";

export function isAllowedTextModel(modelId: string): boolean {
  return textModelsAllowed.includes(modelId);
}
