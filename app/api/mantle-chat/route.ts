import { defaultSystemPrompt } from "@/lib/config";
import { getMantleClient } from "@/lib/mantle/client";
import { mantleSpecFor } from "@/lib/mantle/models";
import type { ChatSettings } from "@/lib/models";

export const dynamic = "force-dynamic";

// Text chat over Bedrock Mantle's OpenAI Responses API. Same request body and SSE events
// as /api/chat (delta / done / usage / error), so the shared chat UI works unchanged.
// store: false — Bedrock retains nothing (default would keep 30 days); the browser sends
// the full history each turn (aws/docs/bedrock-runtime/mantle-responses-api.md).

interface MantleChatBody {
  messages: { role: "user" | "assistant"; content: string }[];
  modelId?: string;
  settings?: ChatSettings;
}

function sse(payload: unknown): Uint8Array {
  return new TextEncoder().encode(`data: ${JSON.stringify(payload)}\n\n`);
}

export async function POST(req: Request): Promise<Response> {
  let body: MantleChatBody;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const spec = mantleSpecFor(body.modelId ?? "");
  if (!spec) return Response.json({ error: `modelId not allowed: ${body.modelId}` }, { status: 400 });
  if (
    !Array.isArray(body.messages) ||
    body.messages.length === 0 ||
    body.messages.some((m) => (m.role !== "user" && m.role !== "assistant") || typeof m.content !== "string")
  ) {
    return Response.json({ error: "messages must be user/assistant text" }, { status: 400 });
  }

  const s = body.settings ?? {};
  const maxTokens = Math.min(spec.maxTokens.max, Math.max(spec.maxTokens.min, s.maxTokens ?? spec.maxTokens.default));
  const effort = s.effort && spec.effort?.levels.includes(s.effort) ? s.effort : undefined;

  let events;
  try {
    events = await getMantleClient().responses.create({
      model: spec.id,
      instructions: defaultSystemPrompt,
      input: body.messages.map((m) => ({ role: m.role, content: m.content })),
      max_output_tokens: Math.round(maxTokens),
      ...(effort ? { reasoning: { effort: effort as never } } : {}),
      store: false,
      stream: true,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[api/mantle-chat] request failed:", message);
    return Response.json({ error: "MantleRequestFailed", message }, { status: 502 });
  }

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      // Same CloudFront keepalive as /api/chat (aws/docs/cloudfront/request-limits.md).
      const keepalive = setInterval(
        () => controller.enqueue(new TextEncoder().encode(": keepalive\n\n")),
        15_000
      );
      const started = Date.now();
      try {
        for await (const event of events) {
          if (event.type === "response.output_text.delta") {
            controller.enqueue(sse({ type: "delta", text: event.delta }));
          } else if (event.type === "response.completed" || event.type === "response.incomplete") {
            const r = event.response;
            const stopReason =
              r.incomplete_details?.reason === "max_output_tokens" ? "max_tokens" : "end_turn";
            controller.enqueue(sse({ type: "done", stopReason }));
            controller.enqueue(
              sse({
                type: "usage",
                usage: { inputTokens: r.usage?.input_tokens, outputTokens: r.usage?.output_tokens },
                latencyMs: Date.now() - started,
              })
            );
          } else if (event.type === "response.failed" || event.type === "error") {
            const message =
              event.type === "error" ? event.message : (event.response.error?.message ?? "Mantle request failed");
            controller.enqueue(sse({ type: "error", message }));
          }
        }
      } catch (err) {
        controller.enqueue(sse({ type: "error", message: err instanceof Error ? err.message : String(err) }));
      } finally {
        clearInterval(keepalive);
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
