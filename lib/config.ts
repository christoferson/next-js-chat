// Server-side configuration from env (spec §6). Never import from client components.

export const awsRegion = process.env.AWS_REGION || "us-east-1";

export const textModelDefault =
  process.env.BEDROCK_TEXT_MODEL_DEFAULT ||
  "global.anthropic.claude-sonnet-4-5-20250929-v1:0";

export const textModelsAllowed: string[] = (
  process.env.BEDROCK_TEXT_MODELS_ALLOWED ||
  "global.anthropic.claude-sonnet-5,global.anthropic.claude-sonnet-4-5-20250929-v1:0"
)
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

export const voiceModelId =
  process.env.BEDROCK_VOICE_MODEL_ID || "amazon.nova-2-sonic-v1:0";

export const defaultSystemPrompt =
  process.env.DEFAULT_SYSTEM_PROMPT ||
  "You are a helpful general-purpose assistant.";

export function isAllowedTextModel(modelId: string): boolean {
  return textModelsAllowed.includes(modelId);
}

// Human-friendly labels for the model selector; falls back to the raw id.
const MODEL_LABELS: Record<string, string> = {
  "global.anthropic.claude-sonnet-5": "Claude Sonnet 5",
  "global.anthropic.claude-sonnet-4-5-20250929-v1:0": "Claude Sonnet 4.5",
};

export function modelLabel(modelId: string): string {
  return MODEL_LABELS[modelId] ?? modelId;
}
