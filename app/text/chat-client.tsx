"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import AssistantMessage from "../components/assistant-message";
import Composer from "../components/composer";
import { PlusIcon, SparkIcon, TuneIcon } from "../components/icons";
import ModelPicker from "../components/model-picker";
import SettingsDrawer, { settingsSummary } from "../components/settings-drawer";
import { useChatStream } from "../components/use-chat-stream";
import { useModelSettings } from "../components/use-model-settings";

// Defaults are the Converse text chat; the Mantle page passes its own API + model list.
export default function ChatClient({
  systemPrompt,
  apiPath = "/api/chat",
  modelsPath = "/api/models",
  tools = true,
}: {
  systemPrompt: string;
  apiPath?: string;
  modelsPath?: string;
  tools?: boolean;
}) {
  const { models, modelId, setModelId, spec, settings, updateSettings, loadError } =
    useModelSettings({ modelsPath });
  const { messages, busy, error, send, reset } = useChatStream();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [input, setInput] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const closeSettings = useCallback(() => setSettingsOpen(false), []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  function newChat() {
    reset();
    inputRef.current?.focus();
  }

  function submit() {
    const text = input.trim();
    if (!text || busy) return;
    setInput("");
    void send(text, {
      modelId,
      modelLabel: spec?.label ?? modelId,
      settings,
      tools,
      apiPath,
      webSearch: !!spec?.webSearch && settings.webSearch !== false,
    });
  }

  const modelLabel = spec?.label ?? "the assistant";
  const shownError = error ?? loadError;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Toolbar */}
      <div className="border-b border-line">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-6 py-3">
          <ModelPicker models={models} value={modelId} onChange={setModelId} disabled={busy} />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              disabled={!spec}
              autoComplete="off"
              aria-label="Model settings"
              title="Model settings"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-card text-[15px] text-body hover:border-accent hover:text-ink disabled:opacity-50"
            >
              <TuneIcon />
            </button>
            <button
              type="button"
              onClick={newChat}
              disabled={busy || messages.length === 0}
              autoComplete="off"
              className="flex items-center gap-1.5 rounded-lg border border-line bg-card px-3 py-1.5 text-sm text-body hover:border-accent hover:text-ink disabled:pointer-events-none disabled:opacity-50"
            >
              <PlusIcon className="text-[14px]" />
              New chat
            </button>
          </div>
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
                  <AssistantMessage
                    key={i}
                    content={m.content}
                    streaming={busy && i === messages.length - 1}
                    toolCalls={m.toolCalls}
                    sources={m.sources}
                  />
                )
              )}
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      {/* Composer */}
      <div className="mx-auto w-full max-w-3xl px-6 pb-5">
        <Composer
          inputRef={inputRef}
          value={input}
          onChange={setInput}
          onSend={submit}
          canSend={!busy && !!input.trim()}
          placeholder={`Message ${modelLabel}…`}
          above={
            shownError && (
              <p className="mb-3 rounded-lg border border-danger/30 bg-danger-soft px-3.5 py-2 text-sm text-danger">
                {shownError}
              </p>
            )
          }
        />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-muted">
          {spec ? (
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="flex items-center gap-1.5 hover:text-ink"
              title="Open model settings"
            >
              <TuneIcon className="text-[12px]" />
              {settingsSummary(spec, settings)}
            </button>
          ) : (
            <span />
          )}
          <span>Enter to send · Shift+Enter for a new line · Not stored</span>
        </div>
      </div>

      <SettingsDrawer
        open={settingsOpen}
        onClose={closeSettings}
        spec={spec}
        settings={settings}
        onChange={updateSettings}
        onReset={() => updateSettings({})}
      />
    </div>
  );
}
