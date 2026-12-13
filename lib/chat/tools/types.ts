// Contract every chat tool implements (Bedrock Converse tool use). Tools run server-side
// only — the browser never supplies tool results. Converse shapes come from the installed
// @aws-sdk/client-bedrock-runtime types.
import type { ToolSpecification, ToolUseBlock } from "@aws-sdk/client-bedrock-runtime";

// JSON value accepted by Converse for tool input / toolResult `json` content.
export type ToolJson = NonNullable<ToolUseBlock["input"]>;

// Per-request facts a tool may need. Extend here when a new tool needs more.
export interface ToolContext {
  timeZone: string; // the user's IANA timezone (from the browser)
}

export interface ToolOutput {
  content: ToolJson; // sent to the model as toolResult content [{ json }]
  isError?: boolean; // shown in the UI; the model sees the error inside `content`
}

export interface ConverseTool {
  // Must match spec.name; the registry dispatches the model's toolUse.name on it.
  readonly name: string;
  readonly spec: ToolSpecification;
  // `input` is the model's parsed toolUse input. Return validation problems as
  // { isError: true } output rather than throwing — the model waits for a result.
  run(input: Record<string, unknown>, ctx: ToolContext): ToolOutput | Promise<ToolOutput>;
}
