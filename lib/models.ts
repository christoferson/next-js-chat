// Text model catalog: one entry per model with the inference settings it accepts — the
// TypeScript counterpart of streamlit-demo cmn/bedrock_models.py. Pure data, safe for
// client components (the settings drawer renders from it via /api/models).
//
// All IDs are global cross-region inference profiles (aws/docs/bedrock-runtime/
// inference-profiles.md). Ranges and effort levels per aws/docs/bedrock-runtime/
// reasoning-effort.md (docs + live Bedrock probe 2026-12-13).
// Keep IDs in sync with TEXT_MODELS_ALLOWED in infra/lib/app-stack.ts (IAM scope).

export interface RangeParam {
  min: number;
  max: number;
  default: number;
  step: number;
}

// How the effort value is sent in additionalModelRequestFields (lib/inference.ts):
//   claude: output_config.effort        openai: reasoning.effort (GPT, Grok, Kimi)
//   nova:   reasoningConfig.maxReasoningEffort
export type EffortStyle = "claude" | "openai" | "nova";

export interface EffortParam {
  style: EffortStyle;
  levels: string[];
  // What happens when no level is chosen (the field is omitted), shown as "Default (…)".
  defaultLabel: string;
}

export interface ModelSpec {
  id: string;
  label: string;
  provider: string;
  // Accepts Converse image blocks (aws/docs/bedrock-runtime/image-input.md); gates the
  // image page's model list and /api/chat image requests.
  vision: boolean;
  // Accepts Converse document blocks (aws/docs/bedrock-runtime/document-input.md); gates the
  // documents page's model list and /api/chat document requests.
  documents?: boolean;
  maxTokens: RangeParam;
  temperature?: RangeParam; // omitted = model rejects sampling parameters
  topP?: RangeParam;
  effort?: EffortParam;
  webSearch?: boolean; // built-in Bedrock web search (Mantle Responses API only)
}

// The user's choices for one model. Unset fields fall back to the model's defaults.
export interface ChatSettings {
  maxTokens?: number;
  temperature?: number;
  topP?: number;
  effort?: string;
  webSearch?: boolean; // unset = on, for models that support it
}

// Claude 5.x: adaptive thinking is always on and counts toward maxTokens, hence the
// higher default. No sampling parameters.
const CLAUDE_TOKENS: RangeParam = { min: 1024, max: 64000, default: 16000, step: 1024 };
const CLAUDE_LEVELS = ["low", "medium", "high", "xhigh", "max"];
// GPT / Grok / Kimi / Nova: 32000 verified accepted by every model below.
const STANDARD_TOKENS: RangeParam = { min: 256, max: 32000, default: 4096, step: 256 };
const OPENAI_STYLE_LEVELS = ["low", "medium", "high", "xhigh", "max"];

function claude(id: string, label: string, defaultEffort: string): ModelSpec {
  return {
    id,
    label,
    provider: "Anthropic",
    vision: true,
    documents: true,
    maxTokens: CLAUDE_TOKENS,
    effort: { style: "claude", levels: CLAUDE_LEVELS, defaultLabel: defaultEffort },
  };
}

// GPT / Grok / Kimi / Ergo: reasoning.effort. All verified to accept images except Ergo.
function openaiStyle(
  id: string,
  label: string,
  provider: string,
  opts: { defaultLabel?: string; vision?: boolean; maxTokens?: RangeParam } = {}
): ModelSpec {
  return {
    id,
    label,
    provider,
    vision: opts.vision ?? true,
    maxTokens: opts.maxTokens ?? STANDARD_TOKENS,
    effort: {
      style: "openai",
      levels: OPENAI_STYLE_LEVELS,
      defaultLabel: opts.defaultLabel ?? "model default",
    },
  };
}

export const TEXT_MODELS: ModelSpec[] = [
  claude("global.anthropic.claude-sonnet-5-5", "Claude Sonnet 5.5", "high"),
  claude("global.anthropic.claude-opus-5-5", "Claude Opus 5.5", "medium"),
  claude("global.anthropic.claude-fable-5-2", "Claude Fable 5.2", "high"),
  claude("global.anthropic.claude-haiku-5-5", "Claude Haiku 5.5", "medium"),
  {
    id: "global.amazon.nova-2-lite-v1:0",
    label: "Amazon Nova 2 Lite",
    provider: "Amazon",
    vision: true,
    documents: true,
    maxTokens: STANDARD_TOKENS,
    temperature: { min: 0, max: 1, default: 0.7, step: 0.1 },
    topP: { min: 0, max: 1, default: 0.9, step: 0.05 },
    // Default is reasoning off. At "high", temperature/topP/maxTokens must be unset.
    effort: { style: "nova", levels: ["low", "medium", "high"], defaultLabel: "off" },
  },
  // Amazon Ergo-1.0 (aws/docs/bedrock-runtime/ergo-1-0.md): text-only, reasoning always on.
  // The model card advises max tokens >= 8192 because reasoning uses part of the budget;
  // max output 131,072.
  openaiStyle("global.amazon.ergo-1.0", "Amazon Ergo 1.0", "Amazon", {
    vision: false,
    maxTokens: { min: 8192, max: 131072, default: 16384, step: 1024 },
  }),
  openaiStyle("global.openai.gpt-6.3-astra", "GPT-6.3 Astra", "OpenAI"),
  openaiStyle("global.openai.gpt-6.2-sol", "GPT-6.2 Sol", "OpenAI"),
  openaiStyle("global.openai.gpt-6.1-terra", "GPT-6.1 Terra", "OpenAI"),
  openaiStyle("global.openai.gpt-6-luna", "GPT-6 Luna", "OpenAI"),
  openaiStyle("global.xai.grok-4.7", "Grok 4.7", "xAI", { defaultLabel: "high" }),
  openaiStyle("global.moonshotai.kimi-k3.1", "Kimi K3.1", "Moonshot AI"),
];

// Models added only via the BEDROCK_TEXT_MODELS_ALLOWED env var get conservative
// settings: max tokens only, no images.
export function specFor(modelId: string): ModelSpec {
  return (
    TEXT_MODELS.find((m) => m.id === modelId) ?? {
      id: modelId,
      label: modelId,
      provider: "",
      vision: false,
      maxTokens: { min: 256, max: 4096, default: 2048, step: 256 },
    }
  );
}

// Nova at high reasoning effort rejects temperature, topP and maxTokens.
export function samplingDisabled(spec: ModelSpec, settings: ChatSettings): boolean {
  return spec.effort?.style === "nova" && settings.effort === "high";
}
