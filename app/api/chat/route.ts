import {
  ConverseStreamCommand,
  type ContentBlock,
  type Message,
} from "@aws-sdk/client-bedrock-runtime";
import { getBedrockClient } from "@/lib/bedrock";
import { defaultSystemPrompt, isAllowedTextModel, textModelDefault } from "@/lib/config";
import {
  base64Bytes,
  detectImageFormat,
  isImageFormat,
  MAX_IMAGE_BYTES,
  MAX_IMAGES_PER_SESSION,
  type ImagePayload,
} from "@/lib/images";
import { buildInference } from "@/lib/inference";
import { specFor, type ChatSettings } from "@/lib/models";

export const dynamic = "force-dynamic";

// Request body: { messages: [{role: "user"|"assistant", content: string,
//                 images?: ImagePayload[]}], modelId?: string, settings?: ChatSettings }
// — settings are clamped/filtered per model; images only on user messages
// (aws/docs/bedrock-runtime/image-input.md), never stored.
// Response: SSE stream of `data: {json}` events — see docstring on sseEvent below.
// Event schema per aws/docs/bedrock-runtime/converse-stream.md.

interface ChatRequestMessage {
  role: "user" | "assistant";
  content: string;
  images?: ImagePayload[];
}

// Returns an error message, or null if every image is acceptable.
function validateImages(messages: ChatRequestMessage[]): string | null {
  let count = 0;
  for (const m of messages) {
    if (m.images === undefined) continue;
    if (m.role !== "user" || !Array.isArray(m.images)) {
      return "images are only allowed as an array on user messages";
    }
    for (const img of m.images) {
      if (!img || !isImageFormat(img.format) || typeof img.data !== "string") {
        return "each image needs format png|jpeg|gif|webp and base64 data";
      }
      if (base64Bytes(img.data) > MAX_IMAGE_BYTES) {
        return `each image must be at most ${MAX_IMAGE_BYTES} bytes`;
      }
      // First 16 base64 chars = 12 bytes, enough for every signature.
      if (!detectImageFormat(Buffer.from(img.data.slice(0, 16), "base64"))) {
        return "each image must be a valid PNG, JPEG, GIF or WebP file";
      }
      count++;
    }
  }
  return count > MAX_IMAGES_PER_SESSION
    ? `at most ${MAX_IMAGES_PER_SESSION} images per conversation`
    : null;
}

function toContent(m: ChatRequestMessage): ContentBlock[] {
  const images: ContentBlock[] = (m.images ?? []).map((img) => {
    const bytes = Buffer.from(img.data, "base64");
    // Send the format the bytes actually are; models reject a mismatched declaration.
    return { image: { format: detectImageFormat(bytes) ?? img.format, source: { bytes } } };
  });
  // Converse rejects empty text blocks; an image-only turn sends just the images.
  return m.content.trim() ? [...images, { text: m.content }] : images;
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

  const imageError = validateImages(body.messages);
  if (imageError) return badRequest(imageError);

  const modelId = body.modelId ?? textModelDefault;
  if (!isAllowedTextModel(modelId)) {
    return badRequest(`modelId not allowed: ${modelId}`);
  }
  const spec = specFor(modelId);
  if (!spec.vision && body.messages.some((m) => m.images?.length)) {
    return badRequest(`${spec.label} does not accept images`);
  }

  const messages: Message[] = body.messages.map((m) => ({
    role: m.role,
    content: toContent(m),
  }));
  if (messages.some((m) => !m.content?.length)) {
    return badRequest("each message needs text or images");
  }

  const command = new ConverseStreamCommand({
    modelId,
    messages,
    system: [{ text: defaultSystemPrompt }],
    ...buildInference(
      spec,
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
      // While a model thinks it may stream nothing visible for a long time; CloudFront
      // drops the request after readTimeout (60s) without bytes
      // (aws/docs/cloudfront/request-limits.md). An SSE comment line keeps it alive and
      // is ignored by the client parser, which only reads `data:` lines.
      const keepalive = setInterval(
        () => controller.enqueue(new TextEncoder().encode(": keepalive\n\n")),
        15_000
      );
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
            controller.enqueue(
              sseEvent({
                type: "usage",
                usage: event.metadata.usage,
                latencyMs: event.metadata.metrics?.latencyMs,
              })
            );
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
