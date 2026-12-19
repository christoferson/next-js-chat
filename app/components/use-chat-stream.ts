"use client";

import { useRef, useState } from "react";
import type { DocumentPayload } from "@/lib/documents";
import type { ImagePayload } from "@/lib/images";
import type { ChatSettings } from "@/lib/models";

// Conversation state + streaming from /api/chat (SSE), shared by the text and image pages.
// Nothing is persisted; the conversation lives in component state only.

export interface ReplyMetrics {
  model: string; // label of the model that answered
  inputTokens?: number;
  outputTokens?: number;
  latencyMs?: number;
}

// A tool the server ran while producing a reply (display only — tool exchanges are not
// sent back as history; the server runs the whole tool loop within one request).
export interface ToolCallView {
  name: string;
  input: unknown;
  result: unknown;
  error: boolean;
}

// A web page the model cited (Mantle web search).
export interface SourceView {
  title: string;
  url: string;
}

export interface ChatMessage<Img extends ImagePayload = ImagePayload> {
  role: "user" | "assistant";
  content: string;
  images?: Img[]; // user turns only
  documents?: (DocumentPayload & { id?: string })[]; // user turns only
  toolCalls?: ToolCallView[]; // assistant turns only
  sources?: SourceView[]; // assistant turns only, unique by url
  metrics?: ReplyMetrics; // assistant turns only, once the reply finishes
}

export function useChatStream<Img extends ImagePayload = ImagePayload>() {
  const [messages, setMessages] = useState<ChatMessage<Img>[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Random id for this chat; the server keys its in-memory conversation (tool records) on it.
  const chatId = useRef(crypto.randomUUID());

  function updateLast(patch: (m: ChatMessage<Img>) => ChatMessage<Img>) {
    setMessages((cur) => {
      const next = [...cur];
      next[next.length - 1] = patch(next[next.length - 1]);
      return next;
    });
  }

  function reset() {
    chatId.current = crypto.randomUUID();
    setMessages([]);
    setError(null);
  }

  async function send(
    text: string,
    opts: {
      modelId: string;
      modelLabel: string;
      settings: ChatSettings;
      images?: Img[];
      documents?: (DocumentPayload & { id?: string })[];
      tools?: boolean; // let the model call the server's text-chat tools
      webSearch?: boolean; // Mantle only: Bedrock's built-in web search
      apiPath?: string; // chat route; defaults to /api/chat (e.g. /api/mantle-chat)
    }
  ): Promise<boolean> {
    if (busy) return false;
    setError(null);
    const userMessage: ChatMessage<Img> = { role: "user", content: text };
    if (opts.images?.length) userMessage.images = opts.images;
    if (opts.documents?.length) userMessage.documents = opts.documents;
    const history = [...messages, userMessage];
    setMessages([...history, { role: "assistant", content: "" }]);
    setBusy(true);

    const started = performance.now();
    const metrics: ReplyMetrics = { model: opts.modelLabel };
    try {
      const res = await fetch(opts.apiPath ?? "/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          // Only the fields the API takes (images: format + data).
          messages: history.map((m) => ({
            role: m.role,
            content: m.content,
            ...(m.images ? { images: m.images.map(({ format, data }) => ({ format, data })) } : {}),
            ...(m.documents
              ? { documents: m.documents.map(({ format, name, data }) => ({ format, name, data })) }
              : {}),
          })),
          modelId: opts.modelId,
          settings: opts.settings,
          tools: opts.tools === true,
          webSearch: opts.webSearch === true,
          chatId: chatId.current,
          // Tools default to the user's timezone (the server runs in UTC).
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        }),
      });
      if (!res.ok || !res.body) {
        const detail = await res.json().catch(() => null);
        throw new Error(detail?.message ?? detail?.error ?? `HTTP ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        // SSE frames are separated by a blank line
        const frames = buffer.split("\n\n");
        buffer = frames.pop() ?? "";
        for (const frame of frames) {
          const line = frame.split("\n").find((l) => l.startsWith("data: "));
          if (!line) continue;
          const evt = JSON.parse(line.slice(6));
          if (evt.type === "delta") {
            updateLast((m) => ({ ...m, content: m.content + evt.text }));
          } else if (evt.type === "tool") {
            const call: ToolCallView = {
              name: evt.name,
              input: evt.input,
              result: evt.result,
              error: !!evt.error,
            };
            updateLast((m) => ({ ...m, toolCalls: [...(m.toolCalls ?? []), call] }));
          } else if (evt.type === "citation") {
            const source: SourceView = { title: evt.title || evt.url, url: evt.url };
            updateLast((m) =>
              m.sources?.some((s) => s.url === source.url)
                ? m
                : { ...m, sources: [...(m.sources ?? []), source] }
            );
          } else if (evt.type === "usage") {
            metrics.inputTokens = evt.usage?.inputTokens;
            metrics.outputTokens = evt.usage?.outputTokens;
            metrics.latencyMs = evt.latencyMs;
          } else if (evt.type === "done" && evt.stopReason === "max_tokens") {
            setError("The reply hit the max-token limit. Raise it in Settings to get longer answers.");
          } else if (evt.type === "error") {
            throw new Error(evt.message);
          }
        }
      }
      // Bedrock's latencyMs when reported, otherwise wall-clock time seen by the browser.
      metrics.latencyMs ??= Math.round(performance.now() - started);
      updateLast((m) => ({ ...m, metrics }));
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      // drop the empty assistant bubble if nothing streamed
      setMessages((cur) =>
        cur[cur.length - 1]?.role === "assistant" && cur[cur.length - 1].content === ""
          ? cur.slice(0, -1)
          : cur
      );
      return false;
    } finally {
      setBusy(false);
    }
  }

  return { messages, busy, error, setError, send, reset };
}
