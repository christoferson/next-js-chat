"use client";

import { useEffect, useRef, useState } from "react";
import {
  CheckIcon,
  ChevronDownIcon,
  CopyIcon,
  PlusIcon,
  SendIcon,
  SparkIcon,
} from "../components/icons";
import MarkdownMessage from "./markdown";

// Copies the reply's raw markdown (what ChatGPT copies too); shows a check for 2s.
function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard needs a secure context + permission; nothing useful to show.
    }
  }

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={copied ? "Copied" : "Copy response"}
      title={copied ? "Copied" : "Copy"}
      className="flex h-7 w-7 items-center justify-center rounded-md text-[14px] text-muted transition-colors hover:bg-accent-soft hover:text-ink"
    >
      {copied ? <CheckIcon className="text-success" /> : <CopyIcon />}
    </button>
  );
}

interface ModelOption {
  id: string;
  label: string;
}

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

const SUGGESTIONS = [
  "Summarize a long document",
  "Draft a polite follow-up email",
  "Explain a concept simply",
];

export default function ChatClient({ systemPrompt }: { systemPrompt: string }) {
  const [models, setModels] = useState<ModelOption[]>([]);
  const [modelId, setModelId] = useState<string>("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    fetch("/api/models")
      .then((r) => r.json())
      .then((data) => {
        setModels(data.models);
        setModelId(data.default);
      })
      .catch(() => setError("Failed to load model list"));
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Grow the composer with its content, up to max-h (then it scrolls).
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [input]);

  function newChat() {
    setMessages([]);
    setError(null);
    inputRef.current?.focus();
  }

  async function send() {
    const text = input.trim();
    if (!text || busy) return;
    setError(null);
    setInput("");
    const history: ChatMessage[] = [...messages, { role: "user", content: text }];
    setMessages([...history, { role: "assistant", content: "" }]);
    setBusy(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history, modelId }),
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
            setMessages((cur) => {
              const next = [...cur];
              const last = next[next.length - 1];
              next[next.length - 1] = { ...last, content: last.content + evt.text };
              return next;
            });
          } else if (evt.type === "error") {
            throw new Error(evt.message);
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      // drop the empty assistant bubble if nothing streamed
      setMessages((cur) =>
        cur[cur.length - 1]?.role === "assistant" && cur[cur.length - 1].content === ""
          ? cur.slice(0, -1)
          : cur
      );
    } finally {
      setBusy(false);
    }
  }

  const modelLabel = models.find((m) => m.id === modelId)?.label ?? "the assistant";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Toolbar */}
      <div className="border-b border-line">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-6 py-3">
          <div className="relative">
            <select
              aria-label="Model"
              className="appearance-none rounded-lg border border-line bg-card py-1.5 pr-9 pl-3 text-sm font-medium text-ink hover:border-line-strong disabled:opacity-60"
              value={modelId}
              onChange={(e) => setModelId(e.target.value)}
              disabled={busy}
            >
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
            <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[14px] text-muted" />
          </div>
          <button
            type="button"
            onClick={newChat}
            disabled={busy || messages.length === 0}
            className="flex items-center gap-1.5 rounded-lg border border-line bg-card px-3 py-1.5 text-sm text-body hover:border-accent hover:text-ink disabled:pointer-events-none disabled:opacity-50"
          >
            <PlusIcon className="text-[14px]" />
            New chat
          </button>
        </div>
      </div>

      {/* Messages */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl px-6 py-8">
          {messages.length === 0 ? (
            <div className="flex flex-col items-center pt-[8vh] text-center">
              <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-accent-soft text-[20px] text-accent">
                <SparkIcon />
              </span>
              <h2 className="text-[22px] font-semibold tracking-tight text-ink">How can I help?</h2>
              <p className="mt-1 max-w-md text-sm text-muted">{systemPrompt}</p>
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => {
                      setInput(s);
                      inputRef.current?.focus();
                    }}
                    className="rounded-full border border-line bg-card px-3.5 py-1.5 text-sm text-body hover:border-accent hover:bg-accent-soft hover:text-ink"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {messages.map((m, i) =>
                m.role === "user" ? (
                  <div key={i} className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl rounded-br-md border border-accent-border bg-accent-soft px-4 py-2.5 whitespace-pre-wrap text-ink">
                      {m.content}
                    </div>
                  </div>
                ) : (
                  <div key={i} className="flex gap-3">
                    <span className="mt-0.5 flex h-7 w-7 flex-none items-center justify-center rounded-lg bg-accent-soft text-[13px] text-accent">
                      <SparkIcon />
                    </span>
                    <div className="min-w-0 flex-1 pt-0.5 text-body">
                      {m.content ? (
                        <>
                          <MarkdownMessage>{m.content}</MarkdownMessage>
                          {/* Hidden while this reply is still streaming */}
                          {!(busy && i === messages.length - 1) && (
                            <div className="mt-1.5 -ml-1.5 flex">
                              <CopyButton text={m.content} />
                            </div>
                          )}
                        </>
                      ) : (
                        busy &&
                        i === messages.length - 1 && (
                          <span className="inline-flex gap-1 py-2" aria-label="Thinking">
                            {[0, 1, 2].map((d) => (
                              <span
                                key={d}
                                className="typing-dot h-1.5 w-1.5 rounded-full bg-accent"
                                style={{ animationDelay: `${d * 0.15}s` }}
                              />
                            ))}
                          </span>
                        )
                      )}
                    </div>
                  </div>
                )
              )}
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      {/* Composer */}
      <div className="mx-auto w-full max-w-3xl px-6 pb-5">
        {error && (
          <p className="mb-3 rounded-lg border border-danger/30 bg-danger-soft px-3.5 py-2 text-sm text-danger">
            {error}
          </p>
        )}
        <form
          className="flex items-end gap-2 rounded-2xl border border-line bg-card p-2 pl-4 shadow-card"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <textarea
            ref={inputRef}
            rows={1}
            className="max-h-48 flex-1 resize-none bg-transparent py-1.5 text-ink outline-none placeholder:text-muted focus:outline-none focus-visible:outline-none"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              // isComposing: don't send while an IME (e.g. Japanese) is mid-composition
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              }
            }}
            placeholder={`Message ${modelLabel}…`}
            autoFocus
          />
          <button
            type="submit"
            aria-label="Send"
            className="flex h-9 w-9 flex-none items-center justify-center rounded-xl bg-accent-solid text-[16px] text-white transition hover:brightness-110 disabled:opacity-40"
            disabled={busy || !input.trim()}
          >
            <SendIcon />
          </button>
        </form>
        <p className="mt-2 text-center text-xs text-muted">
          Enter to send · Shift+Enter for a new line · Conversations are not stored
        </p>
      </div>
    </div>
  );
}
