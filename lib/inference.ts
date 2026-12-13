import type {
  ConverseStreamCommandInput,
  InferenceConfiguration,
} from "@aws-sdk/client-bedrock-runtime";
import { samplingDisabled, type ChatSettings, type ModelSpec, type RangeParam } from "./models";

type AdditionalFields = NonNullable<ConverseStreamCommandInput["additionalModelRequestFields"]>;

// Builds the Converse inferenceConfig + additionalModelRequestFields for one model from
// the user's settings — the counterpart of streamlit-demo cmn/bedrock/converse/
// request_builder.py. Values the model doesn't accept are dropped; numbers are clamped
// to the model's range, so the browser can never send a parameter the model rejects.
// Field shapes per aws/docs/bedrock-runtime/reasoning-effort.md.

function clamp(value: unknown, range: RangeParam): number {
  const n = typeof value === "number" && Number.isFinite(value) ? value : range.default;
  return Math.min(range.max, Math.max(range.min, n));
}

export function buildInference(
  spec: ModelSpec,
  settings: ChatSettings
): {
  inferenceConfig: InferenceConfiguration;
  additionalModelRequestFields?: AdditionalFields;
} {
  const effort =
    spec.effort && typeof settings.effort === "string" && spec.effort.levels.includes(settings.effort)
      ? settings.effort
      : undefined;

  const inferenceConfig: InferenceConfiguration = {};
  if (!samplingDisabled(spec, { effort })) {
    inferenceConfig.maxTokens = Math.round(clamp(settings.maxTokens, spec.maxTokens));
    if (spec.temperature) inferenceConfig.temperature = clamp(settings.temperature, spec.temperature);
    if (spec.topP) inferenceConfig.topP = clamp(settings.topP, spec.topP);
  }

  if (!effort || !spec.effort) return { inferenceConfig };

  // Claude 5.x thinks adaptively by default, so only the effort is sent (no `thinking`).
  const additionalModelRequestFields: AdditionalFields =
    spec.effort.style === "claude"
      ? { output_config: { effort } }
      : spec.effort.style === "nova"
        ? { reasoningConfig: { type: "enabled", maxReasoningEffort: effort } }
        : { reasoning: { effort } };

  return { inferenceConfig, additionalModelRequestFields };
}
