import type { ModelSpec } from "@/lib/models";

// Models offered on the Mantle (OpenAI Responses API) page. Mantle uses model IDs, not
// inference profiles (aws/docs/bedrock-runtime/mantle-responses-api.md).
function gpt(id: string, label: string): ModelSpec {
  return {
    id,
    label,
    provider: "OpenAI",
    vision: false,
    webSearch: true, // GPT-5.4 and later (aws/docs/bedrock-runtime/web-search.md)
    maxTokens: { min: 256, max: 32000, default: 4096, step: 256 },
    effort: {
      style: "openai",
      levels: ["low", "medium", "high", "xhigh", "max"],
      defaultLabel: "model default",
    },
  };
}

export const MANTLE_MODELS: ModelSpec[] = [
  gpt("openai.gpt-6.2-sol", "GPT-6.2 Sol"),
  gpt("openai.gpt-6.1-terra", "GPT-6.1 Terra"),
  gpt("openai.gpt-6-luna", "GPT-6 Luna"),
];

export function mantleSpecFor(modelId: string): ModelSpec | undefined {
  return MANTLE_MODELS.find((m) => m.id === modelId);
}
