import {
  ConverseStreamCommand,
  type ContentBlock,
  type ConverseStreamCommandOutput,
  type Message,
} from "@aws-sdk/client-bedrock-runtime";
import { relayTurn } from "@/lib/chat/converse-stream";
import { conversationStore } from "@/lib/chat/conversation-store";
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
import {
  isDocumentFormat,
  isValidDocumentName,
  MAX_DOCUMENT_BYTES,
  MAX_DOCUMENTS_PER_SESSION,
  type DocumentPayload,
} from "@/lib/documents";
import { buildInference } from "@/lib/inference";
import { specFor, type ChatSettings } from "@/lib/models";
import { isValidTimeZone, textChatTools } from "@/lib/chat/tools";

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
  documents?: DocumentPayload[];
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

// Returns an error message, or null if every document is acceptable
// (aws/docs/bedrock-runtime/document-input.md).
function validateDocuments(messages: ChatRequestMessage[]): string | null {
  const names = new Set<string>();
  for (const m of messages) {
    if (m.documents === undefined) continue;
    if (m.role !== "user" || !Array.isArray(m.documents)) {
      return "documents are only allowed as an array on user messages";
    }
    if (m.documents.length && !m.content.trim()) {
      return "a message with documents needs a question or instruction";
    }
    for (const doc of m.documents) {
      if (!doc || !isDocumentFormat(doc.format) || typeof doc.data !== "string") {
        return "each document needs a supported format and base64 data";
      }
      if (!isValidDocumentName(doc.name)) {
        return "document names may only use letters, digits, single spaces, hyphens, () and []";
      }
      if (names.has(doc.name)) return `duplicate document name: ${doc.name}`;
      names.add(doc.name);
      if (base64Bytes(doc.data) > MAX_DOCUMENT_BYTES) {
        return `each document must be at most ${MAX_DOCUMENT_BYTES} bytes`;
      }
    }
  }
  return names.size > MAX_DOCUMENTS_PER_SESSION
    ? `at most ${MAX_DOCUMENTS_PER_SESSION} documents per conversation`
    : null;
}

function toContent(m: ChatRequestMessage): ContentBlock[] {
  const images: ContentBlock[] = (m.images ?? []).map((img) => {
    const bytes = Buffer.from(img.data, "base64");
    // Send the format the bytes actually are; models reject a mismatched declaration.
    return { image: { format: detectImageFormat(bytes) ?? img.format, source: { bytes } } };
  });
  const documents: ContentBlock[] = (m.documents ?? []).map((doc) => ({
    document: { format: doc.format, name: doc.name, source: { bytes: Buffer.from(doc.data, "base64") } },
  }));
  // Converse rejects empty text blocks; an image-only turn sends just the images.
  const attachments = [...images, ...documents];
  return m.content.trim() ? [...attachments, { text: m.content }] : attachments;
}

interface ChatRequestBody {
  messages: ChatRequestMessage[];
  modelId?: string;
  settings?: ChatSettings;
  tools?: boolean; // offer the text-chat tools (lib/chat/tools) for this request
  timeZone?: string; // browser's IANA timezone, the date/time tool's default
  chatId?: string; // random per-chat id; keys the server-side conversation store
}

// Reasoning blocks are tied to the model that wrote them (signed / encrypted); drop them
// from stored history so switching models mid-chat stays safe. Needed only inside a loop.
function withoutReasoning(messages: Message[]): Message[] {
  return messages.map((m) => ({
    ...m,
    content: (m.content ?? []).filter((b) => !("reasoningContent" in b && b.reasoningContent)),
  }));
}

// Safety cap on model calls per user turn when the model keeps calling tools.
const MAX_TOOL_ROUNDS = 5;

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

  const imageError = validateImages(body.messages) ?? validateDocuments(body.messages);
  if (imageError) return badRequest(imageError);

  const modelId = body.modelId ?? textModelDefault;
  if (!isAllowedTextModel(modelId)) {
    return badRequest(`modelId not allowed: ${modelId}`);
  }
  const spec = specFor(modelId);
  if (!spec.vision && body.messages.some((m) => m.images?.length)) {
    return badRequest(`${spec.label} does not accept images`);
  }
  if (!spec.documents && body.messages.some((m) => m.documents?.length)) {
    return badRequest(`${spec.label} does not accept documents`);
  }

  const textMessages: Message[] = body.messages.map((m) => ({
    role: m.role,
    content: toContent(m),
  }));
  if (textMessages.some((m) => !m.content?.length)) {
    return badRequest("each message needs text or images");
  }

  // Tools (text chat only, opt-in per request): every tool registered in lib/chat/tools.
  // Tools get the browser's timezone, since the server runs in UTC.
  const toolConfig = body.tools === true ? textChatTools.toolConfig : undefined;
  const useTools = toolConfig !== undefined;

  // With tools, the server keeps each chat's full messages (tool records included) so later
  // turns know which tools ran. Use them when they cover exactly the browser's history so
  // far; otherwise (restart, expiry, error turn) fall back to the browser's text history.
  const chatId =
    useTools && typeof body.chatId === "string" && body.chatId.length <= 100 ? body.chatId : undefined;
  const stored = chatId ? conversationStore.get(chatId) : undefined;
  const clientCount = textMessages.length; // fixed before the tool loop grows `messages`
  const messages: Message[] =
    stored && stored.clientCount === clientCount - 1
      ? [...stored.messages, textMessages[clientCount - 1]]
      : [...textMessages]; // a copy: the loop appends tool rounds to `messages`
  const toolContext = { timeZone: isValidTimeZone(body.timeZone) ? body.timeZone : "UTC" };
  const inference = buildInference(
    spec,
    body.settings && typeof body.settings === "object" ? body.settings : {}
  );
  const command = (msgs: Message[]) =>
    new ConverseStreamCommand({
      modelId,
      messages: msgs,
      system: [{ text: defaultSystemPrompt }],
      ...inference,
      // Must be present on every call once history holds toolUse/toolResult blocks.
      ...(toolConfig ? { toolConfig } : {}),
    });

  let response: ConverseStreamCommandOutput;
  try {
    response = await getBedrockClient().send(command(messages));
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
      const emit = (payload: unknown) => controller.enqueue(sseEvent(payload));
      // While a model thinks it may stream nothing visible for a long time; CloudFront
      // drops the request after readTimeout (60s) without bytes
      // (aws/docs/cloudfront/request-limits.md). An SSE comment line keeps it alive and
      // is ignored by the client parser, which only reads `data:` lines.
      const keepalive = setInterval(
        () => controller.enqueue(new TextEncoder().encode(": keepalive\n\n")),
        15_000
      );
      // Usage and latency summed over every model call in this turn (tool rounds included).
      const usage = { inputTokens: 0, outputTokens: 0, totalTokens: 0 };
      let latencyMs = 0;
      let wroteText = false;
      try {
        for (let round = 1; ; round++) {
          const turn = await relayTurn(response.stream, (text, firstInRound) => {
            // Separate text written before a tool call from text after it.
            if (firstInRound && wroteText) emit({ type: "delta", text: "\n\n" });
            wroteText = true;
            emit({ type: "delta", text });
          });
          usage.inputTokens += turn.usage.inputTokens;
          usage.outputTokens += turn.usage.outputTokens;
          usage.totalTokens += turn.usage.totalTokens;
          latencyMs += turn.latencyMs;

          if (!useTools || turn.stopReason !== "tool_use") {
            if (chatId) {
              const text = turn.content.filter((b) => "text" in b && b.text);
              messages.push({ role: "assistant", content: text.length ? text : [{ text: "(no response)" }] });
              conversationStore.set(chatId, {
                messages: withoutReasoning(messages),
                clientCount: clientCount + 1, // + this reply
              });
            }
            emit({ type: "done", stopReason: turn.stopReason });
            break;
          }
          if (round >= MAX_TOOL_ROUNDS) {
            emit({ type: "error", message: `Stopped after ${MAX_TOOL_ROUNDS} tool rounds.` });
            break;
          }

          // Assistant turn goes back unchanged (reasoning + signature, text, toolUse), then
          // one user message with a result for every toolUse.
          messages.push({ role: "assistant", content: turn.content });
          const results: ContentBlock[] = [];
          for (const block of turn.content) {
            if (!("toolUse" in block) || !block.toolUse) continue;
            const { toolUseId, name, input } = block.toolUse;
            const output = await textChatTools.invoke(name ?? "", input, toolContext);
            emit({ type: "tool", name, input, result: output.content, error: !!output.isError });
            results.push({ toolResult: { toolUseId, content: [{ json: output.content }] } });
          }
          messages.push({ role: "user", content: results });
          response = await getBedrockClient().send(command(messages));
        }
        emit({ type: "usage", usage, latencyMs });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error("[api/chat] stream relay error:", message);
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
