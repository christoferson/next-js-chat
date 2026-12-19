"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DOCUMENT_FORMATS,
  documentFormatFromFileName,
  documentName,
  MAX_DOCUMENT_BYTES,
  MAX_DOCUMENTS_PER_SESSION,
  type DocumentPayload,
} from "@/lib/documents";
import { formatBytes } from "@/lib/images";
import AssistantMessage from "../components/assistant-message";
import Composer from "../components/composer";
import { CloseIcon, DocumentIcon, PaperclipIcon, PlusIcon, SparkIcon, TuneIcon } from "../components/icons";
import ModelPicker from "../components/model-picker";
import SettingsDrawer, { settingsSummary } from "../components/settings-drawer";
import { useChatStream } from "../components/use-chat-stream";
import { useModelSettings } from "../components/use-model-settings";

// Document chat: split view — document list (left) + conversation (right), same pattern
// as the image page. Up to MAX_DOCUMENTS_PER_SESSION documents; new ones go with the next
// message and every document is resent each turn (Converse is stateless). Nothing is
// stored: documents live in browser memory only.

const ACCEPT = DOCUMENT_FORMATS.map((f) => `.${f}`).join(",") + ",.htm";

interface SessionDocument extends DocumentPayload {
  id: string;
  fileName: string;
  bytes: number;
}

function readBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ""));
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

// Converse rejects duplicate names in one request: add " (2)", " (3)"...
function uniqueName(name: string, taken: Set<string>): string {
  if (!taken.has(name)) return name;
  for (let n = 2; ; n++) {
    const candidate = `${name.slice(0, 190)} (${n})`;
    if (!taken.has(candidate)) return candidate;
  }
}

export default function DocumentsClient() {
  const { models, modelId, setModelId, spec, settings, updateSettings, loadError } =
    useModelSettings({ documentsOnly: true });
  const { messages, busy, error, send, reset } = useChatStream();
  const [docs, setDocs] = useState<SessionDocument[]>([]);
  const [docErrors, setDocErrors] = useState<string[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [input, setInput] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const dragDepth = useRef(0);
  const docsRef = useRef(docs);
  docsRef.current = docs;

  const sentIds = useMemo(
    () => new Set(messages.flatMap((m) => m.documents?.map((d) => d.id) ?? [])),
    [messages]
  );
  const pending = docs.filter((d) => !sentIds.has(d.id));
  const slotsLeft = MAX_DOCUMENTS_PER_SESSION - docs.length;

  const closeSettings = useCallback(() => setSettingsOpen(false), []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function addFiles(files: File[]) {
    if (files.length === 0) return;
    const room = MAX_DOCUMENTS_PER_SESSION - docsRef.current.length;
    const errors: string[] = [];
    if (files.length > room) {
      errors.push(
        room === 0
          ? `This session already has ${MAX_DOCUMENTS_PER_SESSION} documents. Start a new session to use others.`
          : `Only ${MAX_DOCUMENTS_PER_SESSION} documents per session — ${files.length - room} skipped.`
      );
    }
    setPreparing(true);
    const taken = new Set(docsRef.current.map((d) => d.name));
    const added: SessionDocument[] = [];
    for (const file of files.slice(0, Math.max(0, room))) {
      const format = documentFormatFromFileName(file.name);
      if (!format) {
        errors.push(`${file.name}: unsupported type. Use ${DOCUMENT_FORMATS.join(", ")}.`);
        continue;
      }
      if (file.size > MAX_DOCUMENT_BYTES) {
        errors.push(`${file.name}: ${formatBytes(file.size)} is over the ${formatBytes(MAX_DOCUMENT_BYTES)} limit.`);
        continue;
      }
      if (file.size === 0) {
        errors.push(`${file.name}: the file is empty.`);
        continue;
      }
      try {
        const name = uniqueName(documentName(file.name), taken);
        taken.add(name);
        added.push({
          id: crypto.randomUUID(),
          fileName: file.name,
          name,
          format,
          bytes: file.size,
          data: await readBase64(file),
        });
      } catch (err) {
        errors.push(err instanceof Error ? err.message : String(err));
      }
    }
    setPreparing(false);
    setDocErrors(errors);
    if (added.length) setDocs((cur) => [...cur, ...added]);
  }

  function removeDoc(id: string) {
    setDocs((cur) => cur.filter((d) => d.id !== id));
  }

  function newSession() {
    setDocs([]);
    setDocErrors([]);
    setInput("");
    reset();
  }

  function submit() {
    const text = input.trim();
    if (busy || preparing || !text) return;
    setInput("");
    void send(text, {
      modelId,
      modelLabel: spec?.label ?? modelId,
      settings,
      documents: pending,
    });
  }

  const shownError = error ?? loadError;
  const canSend = !busy && !preparing && !!spec && !!input.trim();

  return (
    <div
      className="relative flex min-h-0 flex-1 flex-col"
      onDragEnter={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        dragDepth.current++;
        setDragging(true);
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) e.preventDefault();
      }}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        dragDepth.current = 0;
        setDragging(false);
        void addFiles(Array.from(e.dataTransfer.files));
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPT}
        multiple
        hidden
        onChange={(e) => {
          void addFiles(Array.from(e.target.files ?? []));
          e.target.value = ""; // allow re-selecting the same file
        }}
      />

      {/* Toolbar */}
      <div className="border-b border-line">
        <div className="flex items-center justify-between gap-3 px-6 py-3">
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
              onClick={newSession}
              disabled={busy || (docs.length === 0 && messages.length === 0)}
              autoComplete="off"
              className="flex items-center gap-1.5 rounded-lg border border-line bg-card px-3 py-1.5 text-sm text-body hover:border-accent hover:text-ink disabled:pointer-events-none disabled:opacity-50"
            >
              <PlusIcon className="text-[14px]" />
              New session
            </button>
          </div>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        {/* Documents */}
        <section
          aria-label="Documents"
          className="flex max-h-[42vh] min-h-0 flex-col gap-3 overflow-y-auto border-b border-line p-4 lg:max-h-none lg:border-r lg:border-b-0 lg:p-6"
        >
          {docs.length === 0 ? (
            <div className="glow-card flex min-h-0 flex-1 flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-line-strong p-6 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-soft text-[24px] text-accent">
                <DocumentIcon />
              </span>
              <h2 className="text-lg font-semibold text-ink">Add documents to start</h2>
              <p className="max-w-sm text-sm text-muted">
                Drag and drop or browse. Up to {MAX_DOCUMENTS_PER_SESSION} documents · PDF, Word,
                Excel, CSV, HTML, Markdown or text · {formatBytes(MAX_DOCUMENT_BYTES)} each.
              </p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="rounded-lg bg-accent-solid px-4 py-2 text-sm font-semibold text-white hover:brightness-110"
              >
                Browse documents
              </button>
            </div>
          ) : (
            <>
              <ul className="space-y-2">
                {docs.map((doc) => {
                  const isPending = !sentIds.has(doc.id);
                  return (
                    <li
                      key={doc.id}
                      className="flex items-center gap-3 rounded-xl border border-line bg-card px-3 py-2.5"
                    >
                      <span className="flex h-9 w-9 flex-none items-center justify-center rounded-lg bg-accent-soft text-[16px] text-accent">
                        <DocumentIcon />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-ink" title={doc.fileName}>
                          {doc.fileName}
                        </p>
                        <p className="text-xs text-muted">
                          {doc.format.toUpperCase()} · {formatBytes(doc.bytes)} ·{" "}
                          {isPending ? "sent with your next message" : "sent"}
                        </p>
                      </div>
                      {isPending && (
                        <button
                          type="button"
                          onClick={() => removeDoc(doc.id)}
                          aria-label={`Remove ${doc.fileName}`}
                          className="flex h-7 w-7 flex-none items-center justify-center rounded-md text-[12px] text-muted hover:bg-danger-soft hover:text-danger"
                        >
                          <CloseIcon />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
              <div className="flex items-center gap-2">
                {slotsLeft > 0 && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex items-center gap-1.5 rounded-lg border border-dashed border-line-strong px-3 py-1.5 text-sm text-muted hover:border-accent hover:text-accent"
                  >
                    <PlusIcon className="text-[13px]" />
                    Add documents
                  </button>
                )}
                <span className="ml-auto text-xs text-muted tabular-nums">
                  {docs.length} / {MAX_DOCUMENTS_PER_SESSION}
                </span>
              </div>
            </>
          )}

          {preparing && <p className="text-xs text-muted">Reading documents…</p>}
          {docErrors.length > 0 && (
            <div className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger">
              <ul className="flex-1 space-y-0.5">
                {docErrors.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => setDocErrors([])}
                aria-label="Dismiss"
                className="text-[13px] opacity-70 hover:opacity-100"
              >
                <CloseIcon />
              </button>
            </div>
          )}
        </section>

        {/* Conversation */}
        <section aria-label="Conversation" className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="px-6 py-6">
              {messages.length === 0 ? (
                <div className="flex flex-col items-center pt-[6vh] text-center">
                  <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-accent-soft text-[20px] text-accent">
                    <SparkIcon />
                  </span>
                  <h2 className="text-[22px] font-semibold tracking-tight text-ink">
                    Ask about your documents
                  </h2>
                  <p className="mt-1 max-w-sm text-sm text-muted">
                    Summarize a report, pull figures from a spreadsheet, or compare two
                    contracts. Follow-up questions keep the same documents.
                  </p>
                </div>
              ) : (
                <div className="space-y-6">
                  {messages.map((m, i) =>
                    m.role === "user" ? (
                      <div key={i} className="flex flex-col items-end gap-2">
                        {m.documents && (
                          <div className="flex flex-wrap justify-end gap-1.5">
                            {m.documents.map((d) => (
                              <span
                                key={d.id ?? d.name}
                                className="flex items-center gap-1.5 rounded-lg border border-accent-border bg-card px-2.5 py-1 text-xs text-body"
                              >
                                <DocumentIcon className="text-[12px] text-accent" />
                                {d.name}.{d.format}
                              </span>
                            ))}
                          </div>
                        )}
                        <div className="max-w-[85%] rounded-2xl rounded-br-md border border-accent-border bg-accent-soft px-4 py-2.5 whitespace-pre-wrap text-ink">
                          {m.content}
                        </div>
                      </div>
                    ) : (
                      <AssistantMessage
                        key={i}
                        content={m.content}
                        streaming={busy && i === messages.length - 1}
                        metrics={m.metrics}
                        showMetrics
                      />
                    )
                  )}
                </div>
              )}
              <div ref={bottomRef} />
            </div>
          </div>

          <div className="px-6 pb-5">
            <Composer
              inputRef={inputRef}
              value={input}
              onChange={setInput}
              onSend={submit}
              canSend={canSend}
              placeholder={docs.length ? "Ask about the documents…" : "Add a document, then ask about it…"}
              leading={
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={slotsLeft === 0}
                  autoComplete="off"
                  aria-label="Attach documents"
                  title={slotsLeft === 0 ? `${MAX_DOCUMENTS_PER_SESSION} documents per session` : "Attach documents"}
                  className="-ml-2 flex h-9 w-9 flex-none items-center justify-center rounded-xl text-[17px] text-muted hover:bg-accent-soft hover:text-ink disabled:opacity-40"
                >
                  <PaperclipIcon />
                </button>
              }
              above={
                <>
                  {shownError && (
                    <p className="mb-3 rounded-lg border border-danger/30 bg-danger-soft px-3.5 py-2 text-sm text-danger">
                      {shownError}
                    </p>
                  )}
                  {pending.length > 0 && (
                    <p className="mb-2 text-xs text-muted">
                      {pending.length === 1 ? "1 document" : `${pending.length} documents`} will be
                      sent with this message.
                    </p>
                  )}
                </>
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
              <span>Drop documents anywhere · Not stored</span>
            </div>
          </div>
        </section>
      </div>

      {dragging && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-bg/80 backdrop-blur-sm">
          <div className="rounded-2xl border-2 border-dashed border-accent bg-card px-8 py-6 text-center shadow-card">
            <DocumentIcon className="mx-auto mb-2 text-[28px] text-accent" />
            <p className="font-medium text-ink">
              {slotsLeft > 0
                ? "Drop documents to add them"
                : `This session already has ${MAX_DOCUMENTS_PER_SESSION} documents`}
            </p>
          </div>
        </div>
      )}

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
