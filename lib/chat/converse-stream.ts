// Reads one Bedrock ConverseStream response for the chat route: forwards visible text as it
// arrives and rebuilds the assistant message so it can be sent back during a tool loop.
// Event/block shapes per the installed @aws-sdk/client-bedrock-runtime types.
// Kept out of app/api/chat/route.ts so it can be
// unit-tested (route files may only export HTTP handlers).
import type { ContentBlock, ConverseStreamOutput } from "@aws-sdk/client-bedrock-runtime";

function concatBytes(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
}

export interface TurnResult {
  content: ContentBlock[]; // the assistant message, blocks in stream order
  stopReason?: string;
  usage: { inputTokens: number; outputTokens: number; totalTokens: number };
  latencyMs: number;
}

// Relays one ConverseStream response: forwards text deltas via onText and rebuilds the
// assistant content blocks by contentBlockIndex — reasoning (text + signature, or
// redacted), text, and toolUse (input streamed as JSON string chunks) — so they can be
// sent back with the tool results (same approach as streamlit-demo 3_7_4).
export async function relayTurn(
  events: AsyncIterable<ConverseStreamOutput> | undefined,
  onText: (text: string, firstInRound: boolean) => void
): Promise<TurnResult> {
  type Block =
    | { kind: "text"; text: string }
    | { kind: "reasoning"; text: string; signature?: string; redacted?: Uint8Array }
    | { kind: "tool"; toolUseId?: string; name?: string; input: string };
  const blocks = new Map<number, Block>();
  const result: TurnResult = {
    content: [],
    usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
    latencyMs: 0,
  };
  let sentText = false;

  for await (const event of events ?? []) {
    if (event.contentBlockStart?.start?.toolUse) {
      const { toolUseId, name } = event.contentBlockStart.start.toolUse;
      blocks.set(event.contentBlockStart.contentBlockIndex ?? 0, { kind: "tool", toolUseId, name, input: "" });
    } else if (event.contentBlockDelta?.delta) {
      const index = event.contentBlockDelta.contentBlockIndex ?? 0;
      const delta = event.contentBlockDelta.delta;
      if (delta.text !== undefined) {
        const block = blocks.get(index);
        if (block?.kind === "text") block.text += delta.text;
        else blocks.set(index, { kind: "text", text: delta.text });
        if (delta.text) {
          onText(delta.text, !sentText);
          sentText = true;
        }
      } else if (delta.toolUse) {
        const block = blocks.get(index);
        if (block?.kind === "tool") block.input += delta.toolUse.input ?? "";
      } else if (delta.reasoningContent) {
        const rc = delta.reasoningContent;
        let block = blocks.get(index);
        if (block?.kind !== "reasoning") {
          block = { kind: "reasoning", text: "" };
          blocks.set(index, block);
        }
        if (rc.text !== undefined) block.text += rc.text;
        if (rc.signature !== undefined) block.signature = rc.signature;
        // Encrypted reasoning (e.g. Ergo) can arrive in several chunks: append, don't replace.
        if (rc.redactedContent !== undefined) {
          const prev = block.redacted;
          block.redacted = prev ? concatBytes(prev, rc.redactedContent) : rc.redactedContent;
        }
      }
    } else if (event.messageStop) {
      result.stopReason = event.messageStop.stopReason;
    } else if (event.metadata) {
      result.usage.inputTokens += event.metadata.usage?.inputTokens ?? 0;
      result.usage.outputTokens += event.metadata.usage?.outputTokens ?? 0;
      result.usage.totalTokens += event.metadata.usage?.totalTokens ?? 0;
      result.latencyMs += event.metadata.metrics?.latencyMs ?? 0;
    } else {
      const err =
        event.internalServerException ??
        event.modelStreamErrorException ??
        event.validationException ??
        event.throttlingException ??
        event.serviceUnavailableException;
      if (err) throw new Error(err.message ?? "stream error");
    }
  }

  for (const index of [...blocks.keys()].sort((a, b) => a - b)) {
    const block = blocks.get(index)!;
    if (block.kind === "text") {
      if (block.text.trim()) result.content.push({ text: block.text }); // Converse rejects blank text
    } else if (block.kind === "reasoning") {
      result.content.push({
        reasoningContent: block.redacted
          ? { redactedContent: block.redacted }
          : { reasoningText: { text: block.text, signature: block.signature } },
      });
    } else {
      let input: Record<string, unknown> = {};
      try {
        input = block.input.trim() ? JSON.parse(block.input) : {};
      } catch {
        // Unparseable input: run the tool with no arguments; it reports what it used.
      }
      result.content.push({
        toolUse: { toolUseId: block.toolUseId, name: block.name, input: input as never },
      });
    }
  }
  return result;
}
