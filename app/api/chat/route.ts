import { ConverseStreamCommand, type Message } from "@aws-sdk/client-bedrock-runtime";
import { getBedrockClient } from "@/lib/bedrock";
import { defaultSystemPrompt, isAllowedTextModel, textModelDefault } from "@/lib/config";
import { buildInference } from "@/lib/inference";
import { specFor, type ChatSettings } from "@/lib/models";

export const dynamic = "force-dynamic";

// Request body: { messages: [{role: "user"|"assistant", content: string}], modelId?: string,
//                 settings?: ChatSettings } — settings are clamped/filtered per model.
// Response: SSE stream of `data: {json}` events — see docstring on sseEvent below.
// Event schema per aws/docs/bedrock-runtime/converse-stream.md.

interface ChatRequestMessage {
  role: "user" | "assistant";
  content: string;
}

interface ChatRequestBody {
  messages: ChatRequestMessage[];
  modelId?: string;
  settings?: ChatSettings;
}

function sseEvent(payload: unknown): Uint8Array {
  return new TextEncoder().encode(`data: ${JSON.stringify(payload)}\n\n`);
}

function badRequest(message: string): Response {
  return Response.json({ error: message }, { status: 400 });
}

export async function POST(req: Request): Promise<Response> {
  let body: ChatRequestBody;
  try {
    body = await req.json();
  } catch {
    return badRequest("Invalid JSON body");
  }

  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return badRequest("messages must be a non-empty array");
  }
  for (const m of body.messages) {
    if ((m.role !== "user" && m.role !== "assistant") || typeof m.content !== "string") {
      return badRequest("each message needs role user|assistant and string content");
    }
  }

  const modelId = body.modelId ?? textModelDefault;
  if (!isAllowedTextModel(modelId)) {
    return badRequest(`modelId not allowed: ${modelId}`);
  }

  const messages: Message[] = body.messages.map((m) => ({
    role: m.role,
    content: [{ text: m.content }],
  }));

  const command = new ConverseStreamCommand({
    modelId,
    messages,
    system: [{ text: defaultSystemPrompt }],
    ...buildInference(
      specFor(modelId),
      body.settings && typeof body.settings === "object" ? body.settings : {}
    ),
  });

  let response;
  try {
    response = await getBedrockClient().send(command);
  } catch (err) {
    const name = err instanceof Error ? err.name : "UnknownError";
    const message = err instanceof Error ? err.message : String(err);
    console.error("[api/chat] Bedrock request failed:", name, message);
    const status =
      name === "ThrottlingException" ? 429 :
      name === "AccessDeniedException" ? 502 :
      name === "ValidationException" ? 400 : 502;
    return Response.json({ error: name, message }, { status });
  }

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const event of response.stream ?? []) {
          if (event.contentBlockDelta?.delta?.text) {
            controller.enqueue(
              sseEvent({ type: "delta", text: event.contentBlockDelta.delta.text })
            );
          } else if (event.messageStop) {
            controller.enqueue(
              sseEvent({ type: "done", stopReason: event.messageStop.stopReason })
            );
          } else if (event.metadata?.usage) {
            controller.enqueue(sseEvent({ type: "usage", usage: event.metadata.usage }));
          } else if (
            event.internalServerException ||
            event.modelStreamErrorException ||
            event.validationException ||
            event.throttlingException ||
            event.serviceUnavailableException
          ) {
            const errEvent =
              event.internalServerException ??
              event.modelStreamErrorException ??
              event.validationException ??
              event.throttlingException ??
              event.serviceUnavailableException;
            controller.enqueue(
              sseEvent({ type: "error", message: errEvent?.message ?? "stream error" })
            );
            break;
          }
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error("[api/chat] stream relay error:", message);
        controller.enqueue(sseEvent({ type: "error", message }));
      } finally {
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
