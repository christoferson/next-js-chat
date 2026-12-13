import type { ConverseStreamOutput } from "@aws-sdk/client-bedrock-runtime";
import { describe, expect, it } from "vitest";
import { relayTurn } from "@/lib/chat/converse-stream";

// Feeds hand-written ConverseStream events to relayTurn (shapes as in the SDK types).
async function* stream(events: unknown[]): AsyncIterable<ConverseStreamOutput> {
  for (const e of events) yield e as ConverseStreamOutput;
}

const delta = (index: number, d: unknown) => ({ contentBlockDelta: { contentBlockIndex: index, delta: d } });

describe("relayTurn", () => {
  it("forwards text and records usage + stop reason", async () => {
    const texts: Array<[string, boolean]> = [];
    const turn = await relayTurn(
      stream([
        delta(0, { text: "Hel" }),
        delta(0, { text: "lo" }),
        { messageStop: { stopReason: "end_turn" } },
        { metadata: { usage: { inputTokens: 5, outputTokens: 2, totalTokens: 7 }, metrics: { latencyMs: 120 } } },
      ]),
      (t, first) => texts.push([t, first])
    );
    expect(texts).toEqual([["Hel", true], ["lo", false]]);
    expect(turn.content).toEqual([{ text: "Hello" }]);
    expect(turn.stopReason).toBe("end_turn");
    expect(turn.usage).toEqual({ inputTokens: 5, outputTokens: 2, totalTokens: 7 });
    expect(turn.latencyMs).toBe(120);
  });

  it("rebuilds reasoning (with signature), text and toolUse in block order", async () => {
    const turn = await relayTurn(
      stream([
        delta(0, { reasoningContent: { text: "Need " } }),
        delta(0, { reasoningContent: { text: "the time." } }),
        delta(0, { reasoningContent: { signature: "sig123" } }),
        delta(1, { text: "Let me check." }),
        { contentBlockStart: { contentBlockIndex: 2, start: { toolUse: { toolUseId: "t1", name: "get_current_datetime" } } } },
        delta(2, { toolUse: { input: '{"timez' } }),
        delta(2, { toolUse: { input: 'one":"UTC"}' } }),
        { messageStop: { stopReason: "tool_use" } },
      ]),
      () => {}
    );
    expect(turn.stopReason).toBe("tool_use");
    expect(turn.content).toEqual([
      { reasoningContent: { reasoningText: { text: "Need the time.", signature: "sig123" } } },
      { text: "Let me check." },
      { toolUse: { toolUseId: "t1", name: "get_current_datetime", input: { timezone: "UTC" } } },
    ]);
  });

  it("joins encrypted reasoning that arrives in several chunks (Ergo)", async () => {
    const turn = await relayTurn(
      stream([
        delta(0, { reasoningContent: { redactedContent: new Uint8Array([1, 2]) } }),
        delta(0, { reasoningContent: { redactedContent: new Uint8Array([3]) } }),
        { messageStop: { stopReason: "tool_use" } },
      ]),
      () => {}
    );
    expect(turn.content).toEqual([{ reasoningContent: { redactedContent: new Uint8Array([1, 2, 3]) } }]);
  });

  it("drops blank text blocks and uses {} for empty or invalid tool input", async () => {
    const turn = await relayTurn(
      stream([
        delta(0, { text: "  " }),
        { contentBlockStart: { contentBlockIndex: 1, start: { toolUse: { toolUseId: "a", name: "x" } } } },
        { contentBlockStart: { contentBlockIndex: 2, start: { toolUse: { toolUseId: "b", name: "x" } } } },
        delta(2, { toolUse: { input: "{not json" } }),
      ]),
      () => {}
    );
    expect(turn.content).toEqual([
      { toolUse: { toolUseId: "a", name: "x", input: {} } },
      { toolUse: { toolUseId: "b", name: "x", input: {} } },
    ]);
  });

  it("throws on stream exception events", async () => {
    await expect(
      relayTurn(stream([{ throttlingException: { message: "slow down" } }]), () => {})
    ).rejects.toThrow("slow down");
  });
});
