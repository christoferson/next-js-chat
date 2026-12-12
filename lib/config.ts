// Server-side configuration from env (spec §6). Never import from client components.

export const awsRegion = process.env.AWS_REGION || "us-east-1";

// Text models: global cross-region inference profiles only (aws/docs/bedrock-runtime/
// inference-profiles.md). IDs mirror the catalog in streamlit-demo cmn/bedrock_models.py.
// Keep in sync with TEXT_MODELS_ALLOWED in infra/lib/app-stack.ts (IAM scope).
const TEXT_MODELS: { id: string; label: string }[] = [
  { id: "global.anthropic.claude-sonnet-5-5", label: "Claude Sonnet 5.5" },
  { id: "global.anthropic.claude-opus-5-5", label: "Claude Opus 5.5" },
  { id: "global.anthropic.claude-fable-5-2", label: "Claude Fable 5.2" },
  { id: "global.anthropic.claude-haiku-5-5", label: "Claude Haiku 5.5" },
  { id: "global.amazon.nova-2-lite-v1:0", label: "Amazon Nova 2 Lite" },
  { id: "global.openai.gpt-6.3-astra", label: "GPT-6.3 Astra" },
  { id: "global.xai.grok-4.7", label: "Grok 4.7" },
  { id: "global.moonshotai.kimi-k3.1", label: "Kimi K3.1" },
];

export const textModelDefault =
  process.env.BEDROCK_TEXT_MODEL_DEFAULT || TEXT_MODELS[0].id;

export const textModelsAllowed: string[] = process.env.BEDROCK_TEXT_MODELS_ALLOWED
  ? process.env.BEDROCK_TEXT_MODELS_ALLOWED.split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  : TEXT_MODELS.map((m) => m.id);

export const voiceModelId =
  process.env.BEDROCK_VOICE_MODEL_ID || "amazon.nova-2-sonic-v1:0";

export const defaultSystemPrompt =
  process.env.DEFAULT_SYSTEM_PROMPT ||
  "You are a helpful general-purpose assistant.";

export function isAllowedTextModel(modelId: string): boolean {
  return textModelsAllowed.includes(modelId);
}

// Human-friendly labels for the model selector; falls back to the raw id.
const MODEL_LABELS: Record<string, string> = Object.fromEntries(
  TEXT_MODELS.map((m) => [m.id, m.label])
);

export function modelLabel(modelId: string): string {
  return MODEL_LABELS[modelId] ?? modelId;
}
