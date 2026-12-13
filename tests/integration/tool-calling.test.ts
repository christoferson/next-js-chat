// Integration: every allowed model calls the text-chat tools through /api/chat.
// Needs a running server (npm run dev) with AWS credentials; calls Bedrock (costs tokens).
// Run: npm run test:integration   (BASE_URL defaults to http://localhost:3000)
import { beforeAll, describe, expect, it } from "vitest";
import { TEXT_MODELS, type ModelSpec } from "@/lib/models";

const MODEL_TIMEOUT_MS = 120_000; // a tool loop is 2+ model calls

// Not BASE_URL: Vite sets that to "/" itself.
const BASE_URL = process.env.CHAT_TEST_URL ?? "http://localhost:3000";

interface SseEvent {
  type: string;
  [key: string]: unknown;
}

async function chat(body: unknown): Promise<SseEvent[]> {
  const res = await fetch(`${BASE_URL}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  expect(res.status, await res.clone().text()).toBe(200);
  return (await res.text())
    .split("\n\n")
    .map((frame) => frame.split("\n").find((l) => l.startsWith("data: ")))
    .filter((l): l is string => !!l)
    .map((l) => JSON.parse(l.slice(6)));
}

let models: ModelSpec[] = [];

beforeAll(async () => {
  const res = await fetch(`${BASE_URL}/api/models`).catch(() => {
    throw new Error(`No server at ${BASE_URL} — start it with npm run dev`);
  });
  models = (await res.json()).models;
});

describe("tool calling via /api/chat", () => {
  // One test per model: Converse unifies the request shape, not model behaviour
  // (e.g. Ergo streams encrypted reasoning that must be passed back intact).
  it.each(TEXT_MODELS.map((m) => [m.label, m.id]))("%s answers with the date/time tool", async (_label, modelId) => {
    if (!models.some((m) => m.id === modelId)) return; // not allowed by this server's env
    const events = await chat({
      modelId,
      tools: true,
      timeZone: "Asia/Tokyo",
      messages: [{ role: "user", content: "What is the date and time for me, and in New York?" }],
    });
    const error = events.find((e) => e.type === "error");
    expect(error?.message, "stream error").toBeUndefined();

    const tools = events.filter((e) => e.type === "tool");
    expect(tools.length).toBeGreaterThanOrEqual(1);
    expect(tools.every((t) => t.name === "get_current_datetime" && !t.error)).toBe(true);
    expect(events.find((e) => e.type === "done")?.stopReason).toBe("end_turn");

    const text = events.filter((e) => e.type === "delta").map((e) => e.text).join("");
    expect(text).toMatch(/\d{1,2}:\d{2}/); // mentions a clock time
  }, MODEL_TIMEOUT_MS);

  it("rejects images for a text-only model", async () => {
    const res = await fetch(`${BASE_URL}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        modelId: "global.amazon.ergo-1.0",
        messages: [
          {
            role: "user",
            content: "x",
            images: [
              {
                format: "png",
                data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC",
              },
            ],
          },
        ],
      }),
    });
    expect(res.status).toBe(400);
  });
});
