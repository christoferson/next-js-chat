import type { ResponseInputItem } from "openai/resources/responses/responses";
import { mantleConversationStore } from "@/lib/chat/conversation-store";
import { isValidTimeZone, textChatTools } from "@/lib/chat/tools";
import { defaultSystemPrompt } from "@/lib/config";
import { getMantleClient } from "@/lib/mantle/client";
import { mantleSpecFor } from "@/lib/mantle/models";
import type { ChatSettings } from "@/lib/models";

export const dynamic = "force-dynamic";

// Text chat over Bedrock Mantle's OpenAI Responses API. Same request body and SSE events
// as /api/chat (delta / tool / done / usage / error), so the shared chat UI works unchanged.
// store: false — Bedrock retains nothing (default would keep 30 days), so every call resends
// the full input (aws/docs/bedrock-runtime/mantle-responses-api.md). Tools are the same
// lib/chat/tools registry as /api/chat, offered as Responses function tools.
// webSearch adds Bedrock's built-in web_search tool; citations stream as `citation` events
// and must be shown to users (aws/docs/bedrock-runtime/web-search.md).

interface MantleChatBody {
  messages: { role: "user" | "assistant"; content: string }[];
  modelId?: string;
  settings?: ChatSettings;
  tools?: boolean;
  webSearch?: boolean;
  timeZone?: string;
  chatId?: string;
}

const MAX_TOOL_ROUNDS = 5;

function sse(payload: unknown): Uint8Array {
  return new TextEncoder().encode(`data: ${JSON.stringify(payload)}\n\n`);
}

function parseArgs(json: string): unknown {
  try {
    return JSON.parse(json);
  } catch {
    return {};
  }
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

  const useTools = body.tools === true && textChatTools.size > 0;
  // external_web_access: false keeps Search/Fetch inside the AWS boundary (no live fetches).
  const tools = [
    ...(useTools ? textChatTools.functionTools : []),
    ...(body.webSearch === true && spec.webSearch ? [{ type: "web_search" as const, external_web_access: false }] : []),
  ];
  const toolContext = { timeZone: isValidTimeZone(body.timeZone) ? body.timeZone : "UTC" };

  // Same scheme as /api/chat: the server keeps each chat's items (tool calls included) and
  // uses them when they cover exactly the browser's history so far.
  const textItems: ResponseInputItem[] = body.messages.map((m) => ({ role: m.role, content: m.content }));
  const chatId =
    useTools && typeof body.chatId === "string" && body.chatId.length <= 100 ? body.chatId : undefined;
  const stored = chatId ? mantleConversationStore.get(chatId) : undefined;
  const clientCount = textItems.length;
  const base =
    stored && stored.clientCount === clientCount - 1
      ? [...stored.messages, textItems[clientCount - 1]]
      : textItems;
  // `input` gets each round's raw output (reasoning included, needed within a turn);
  // `history` is what gets stored: no reasoning or item ids, so model switches stay safe.
  const input: ResponseInputItem[] = [...base];
  const history: ResponseInputItem[] = [...base];

  const create = () =>
    getMantleClient().responses.create({
      model: spec.id,
      instructions: defaultSystemPrompt,
      input,
      max_output_tokens: Math.round(maxTokens),
      ...(effort ? { reasoning: { effort: effort as never } } : {}),
      ...(tools.length ? { tools, include: ["reasoning.encrypted_content" as const] } : {}),
      store: false,
      stream: true,
    });

  let events: Awaited<ReturnType<typeof create>>;
  try {
    events = await create();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[api/mantle-chat] request failed:", message);
    return Response.json({ error: "MantleRequestFailed", message }, { status: 502 });
  }

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (payload: unknown) => controller.enqueue(sse(payload));
      // Same CloudFront keepalive as /api/chat (aws/docs/cloudfront/request-limits.md).
      const keepalive = setInterval(
        () => controller.enqueue(new TextEncoder().encode(": keepalive\n\n")),
        15_000
      );
      const started = Date.now();
      const usage = { inputTokens: 0, outputTokens: 0 };
      let wroteText = false;
      try {
        for (let round = 1; ; round++) {
          let text = "";
          let final;
          for await (const event of events) {
            if (event.type === "response.output_text.delta") {
              if (!text && wroteText) emit({ type: "delta", text: "\n\n" });
              text += event.delta;
              wroteText = true;
              emit({ type: "delta", text: event.delta });
            } else if (
              event.type === "response.output_text.annotation.added" &&
              event.annotation?.type === "url_citation"
            ) {
              emit({ type: "citation", title: event.annotation.title, url: event.annotation.url });
            } else if (event.type === "response.completed" || event.type === "response.incomplete") {
              final = event.response;
            } else if (event.type === "response.failed") {
              throw new Error(event.response.error?.message ?? "Mantle request failed");
            } else if (event.type === "error") {
              throw new Error(event.message);
            }
          }
          if (!final) throw new Error("Mantle stream ended without a response");
          usage.inputTokens += final.usage?.input_tokens ?? 0;
          usage.outputTokens += final.usage?.output_tokens ?? 0;

          const calls = final.output.filter((o) => o.type === "function_call");
          if (text) history.push({ role: "assistant", content: text });
          if (!useTools || calls.length === 0) {
            if (chatId) {
              if (!text) history.push({ role: "assistant", content: "(no response)" });
              mantleConversationStore.set(chatId, { messages: history, clientCount: clientCount + 1 });
            }
            const stopReason =
              final.incomplete_details?.reason === "max_output_tokens" ? "max_tokens" : "end_turn";
            emit({ type: "done", stopReason });
            break;
          }
          if (round >= MAX_TOOL_ROUNDS) {
            emit({ type: "error", message: `Stopped after ${MAX_TOOL_ROUNDS} tool rounds.` });
            break;
          }

          input.push(...(final.output as ResponseInputItem[]));
          for (const call of calls) {
            const args = parseArgs(call.arguments);
            const out = await textChatTools.invoke(call.name, args, toolContext);
            emit({ type: "tool", name: call.name, input: args, result: out.content, error: !!out.isError });
            const result: ResponseInputItem = {
              type: "function_call_output",
              call_id: call.call_id,
              output: JSON.stringify(out.content),
            };
            input.push(result);
            history.push(
              { type: "function_call", call_id: call.call_id, name: call.name, arguments: call.arguments },
              result
            );
          }
          events = await create();
        }
        emit({ type: "usage", usage, latencyMs: Date.now() - started });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error("[api/mantle-chat] stream relay error:", message);
        emit({ type: "error", message });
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
