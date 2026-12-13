"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatBytes, MAX_IMAGE_BYTES, MAX_IMAGES_PER_SESSION, RESIZE_LONG_EDGE } from "@/lib/images";
import AssistantMessage from "../components/assistant-message";
import Composer from "../components/composer";
import { CloseIcon, ImageIcon, PaperclipIcon, PlusIcon, SparkIcon, TuneIcon } from "../components/icons";
import ModelPicker from "../components/model-picker";
import SettingsDrawer, { settingsSummary } from "../components/settings-drawer";
import { useChatStream } from "../components/use-chat-stream";
import { useModelSettings } from "../components/use-model-settings";
import { prepareImage, type SessionImage } from "./image-utils";

// Image reasoning page: split view — image stage (left) + conversation (right).
// An image session holds up to MAX_IMAGES_PER_SESSION images; images added since the last
// turn are sent with the next message, and every image is resent with each turn
// (Converse is stateless). Nothing is stored: images live in memory as object URLs.

const ACCEPT = "image/png,image/jpeg,image/gif,image/webp";

function imageFiles(list: FileList | null | undefined): File[] {
  return Array.from(list ?? []).filter((f) => f.type.startsWith("image/") || f.type === "");
}

export default function VisionClient() {
  const { models, modelId, setModelId, spec, settings, updateSettings, loadError } =
    useModelSettings({ visionOnly: true });
  const { messages, busy, error, send, reset } = useChatStream<SessionImage>();
  const [images, setImages] = useState<SessionImage[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [autoResize, setAutoResize] = useState(true);
  const [imageErrors, setImageErrors] = useState<string[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [input, setInput] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const dragDepth = useRef(0);
  // Latest values for the window-level paste listener.
  const imagesRef = useRef(images);
  imagesRef.current = images;

  const sentIds = useMemo(
    () => new Set(messages.flatMap((m) => m.images?.map((i) => i.id) ?? [])),
    [messages]
  );
  const pending = images.filter((i) => !sentIds.has(i.id));
  const selected = images.find((i) => i.id === selectedId) ?? images[images.length - 1];
  const slotsLeft = MAX_IMAGES_PER_SESSION - images.length;

  const closeSettings = useCallback(() => setSettingsOpen(false), []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const addFiles = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;
      const room = MAX_IMAGES_PER_SESSION - imagesRef.current.length;
      const errors: string[] = [];
      if (files.length > room) {
        errors.push(
          room === 0
            ? `This session already has ${MAX_IMAGES_PER_SESSION} images. Start a new session to use others.`
            : `Only ${MAX_IMAGES_PER_SESSION} images per session — ${files.length - room} skipped.`
        );
      }
      setPreparing(true);
      const added: SessionImage[] = [];
      for (const file of files.slice(0, Math.max(0, room))) {
        try {
          added.push(await prepareImage(file, autoResize));
        } catch (err) {
          errors.push(err instanceof Error ? err.message : String(err));
        }
      }
      setPreparing(false);
      setImageErrors(errors);
      if (added.length) {
        setImages((cur) => [...cur, ...added]);
        setSelectedId(added[added.length - 1].id);
        setZoomed(false);
      }
    },
    [autoResize]
  );

  // Paste from clipboard anywhere on the page. Plain-text pastes are left alone.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = imageFiles(e.clipboardData?.files);
      if (files.length) {
        e.preventDefault();
        void addFiles(files);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [addFiles]);

  // Object URLs are released when images are removed or the page unmounts.
  useEffect(() => () => imagesRef.current.forEach((i) => URL.revokeObjectURL(i.url)), []);

  function removeImage(id: string) {
    setImages((cur) => {
      const img = cur.find((i) => i.id === id);
      if (img) URL.revokeObjectURL(img.url);
      return cur.filter((i) => i.id !== id);
    });
    if (selectedId === id) setSelectedId(null);
  }

  function newSession() {
    images.forEach((i) => URL.revokeObjectURL(i.url));
    setImages([]);
    setSelectedId(null);
    setImageErrors([]);
    setInput("");
    reset();
  }

  function submit() {
    const text = input.trim();
    if (busy || preparing || (!text && pending.length === 0)) return;
    setInput("");
    void send(text, {
      modelId,
      modelLabel: spec?.label ?? modelId,
      settings,
      images: pending,
    });
  }

  const shownError = error ?? loadError;
  const canSend = !busy && !preparing && !!spec && (!!input.trim() || pending.length > 0);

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
        void addFiles(imageFiles(e.dataTransfer.files));
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPT}
        multiple
        hidden
        onChange={(e) => {
          void addFiles(imageFiles(e.target.files));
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
              disabled={busy || (images.length === 0 && messages.length === 0)}
              autoComplete="off"
              className="flex items-center gap-1.5 rounded-lg border border-line bg-card px-3 py-1.5 text-sm text-body hover:border-accent hover:text-ink disabled:pointer-events-none disabled:opacity-50"
            >
              <PlusIcon className="text-[14px]" />
              New session
            </button>
          </div>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        {/* Image stage */}
        <section
          aria-label="Images"
          className="flex h-[42vh] min-h-0 flex-col gap-3 border-b border-line p-4 lg:h-auto lg:border-r lg:border-b-0 lg:p-6"
        >
          {images.length === 0 ? (
            <div className="glow-card flex min-h-0 flex-1 flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-line-strong p-6 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-soft text-[24px] text-accent">
                <ImageIcon />
              </span>
              <h2 className="text-lg font-semibold text-ink">Add images to start</h2>
              <p className="max-w-sm text-sm text-muted">
                Drag and drop, paste with Ctrl+V, or browse. Up to {MAX_IMAGES_PER_SESSION} images ·
                PNG, JPEG, GIF or WebP · {formatBytes(MAX_IMAGE_BYTES)} each.
              </p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="rounded-lg bg-accent-solid px-4 py-2 text-sm font-semibold text-white hover:brightness-110"
              >
                Browse images
              </button>
            </div>
          ) : (
            <>
              <div
                className={`relative min-h-0 flex-1 rounded-2xl border border-line bg-bg-alt ${
                  zoomed ? "overflow-auto" : "flex items-center justify-center overflow-hidden"
                }`}
              >
                {selected && (
                  <img
                    src={selected.url}
                    alt={selected.name}
                    onClick={() => setZoomed((z) => !z)}
                    title={zoomed ? "Click to fit" : "Click to view at full size"}
                    className={
                      zoomed
                        ? "max-w-none cursor-zoom-out"
                        : "max-h-full max-w-full cursor-zoom-in object-contain"
                    }
                  />
                )}
              </div>

              {selected && (
                <p className="truncate text-xs text-muted" title={selected.name}>
                  <span className="text-body">{selected.name}</span> · {selected.width}×{selected.height} ·{" "}
                  {formatBytes(selected.bytes)}
                  {selected.original &&
                    ` · resized from ${selected.original.width}×${selected.original.height} (${formatBytes(selected.original.bytes)})`}
                  {" · "}
                  {sentIds.has(selected.id) ? "sent" : "sent with your next message"}
                </p>
              )}

              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {images.map((img) => {
                  const isPending = !sentIds.has(img.id);
                  return (
                    <div key={img.id} className="group relative flex-none">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedId(img.id);
                          setZoomed(false);
                        }}
                        aria-label={`Show ${img.name}`}
                        className={`block h-16 w-16 overflow-hidden rounded-lg border-2 ${
                          selected?.id === img.id ? "border-accent" : "border-transparent hover:border-line-strong"
                        }`}
                      >
                        <img src={img.url} alt="" className="h-full w-full object-cover" />
                      </button>
                      {isPending && (
                        <>
                          <span
                            className="absolute top-1 left-1 h-2 w-2 rounded-full bg-accent-solid ring-2 ring-card"
                            title="Not sent yet"
                          />
                          <button
                            type="button"
                            onClick={() => removeImage(img.id)}
                            aria-label={`Remove ${img.name}`}
                            className="absolute -top-1.5 -right-1.5 hidden h-5 w-5 items-center justify-center rounded-full border border-line bg-card text-[10px] text-muted group-hover:flex hover:text-danger"
                          >
                            <CloseIcon />
                          </button>
                        </>
                      )}
                    </div>
                  );
                })}
                {slotsLeft > 0 && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    aria-label="Add images"
                    className="flex h-16 w-16 flex-none items-center justify-center rounded-lg border-2 border-dashed border-line-strong text-[18px] text-muted hover:border-accent hover:text-accent"
                  >
                    <PlusIcon />
                  </button>
                )}
                <span className="ml-auto flex-none text-xs text-muted tabular-nums">
                  {images.length} / {MAX_IMAGES_PER_SESSION}
                </span>
              </div>
            </>
          )}

          {preparing && <p className="text-xs text-muted">Preparing images…</p>}
          {imageErrors.length > 0 && (
            <div className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger">
              <ul className="flex-1 space-y-0.5">
                {imageErrors.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => setImageErrors([])}
                aria-label="Dismiss"
                className="text-[13px] opacity-70 hover:opacity-100"
              >
                <CloseIcon />
              </button>
            </div>
          )}

          <label className="flex items-start gap-2 text-sm text-body">
            <input
              type="checkbox"
              checked={autoResize}
              onChange={(e) => setAutoResize(e.target.checked)}
              className="mt-1 accent-accent-solid"
            />
            <span>
              Auto-resize large images
              <span className="block text-xs text-muted">
                {autoResize
                  ? `Images over ${RESIZE_LONG_EDGE.toLocaleString()} px or ${formatBytes(MAX_IMAGE_BYTES)} are shrunk to JPEG before upload — fewer tokens, faster replies.`
                  : `Images are sent as-is. Over 8,000 px or ${formatBytes(MAX_IMAGE_BYTES)} are rejected.`}
              </span>
            </span>
          </label>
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
                    Ask about your images
                  </h2>
                  <p className="mt-1 max-w-sm text-sm text-muted">
                    Describe a scene, read text, explain a chart, count objects, or compare
                    images. Follow-up questions keep the same images.
                  </p>
                </div>
              ) : (
                <div className="space-y-6">
                  {messages.map((m, i) =>
                    m.role === "user" ? (
                      <div key={i} className="flex flex-col items-end gap-2">
                        {m.images && (
                          <div className="flex flex-wrap justify-end gap-1.5">
                            {m.images.map((img) => (
                              <button
                                key={img.id}
                                type="button"
                                onClick={() => {
                                  setSelectedId(img.id);
                                  setZoomed(false);
                                }}
                                aria-label={`Show ${img.name}`}
                                className="h-14 w-14 overflow-hidden rounded-lg border border-accent-border"
                              >
                                <img src={img.url} alt="" className="h-full w-full object-cover" />
                              </button>
                            ))}
                          </div>
                        )}
                        {m.content && (
                          <div className="max-w-[85%] rounded-2xl rounded-br-md border border-accent-border bg-accent-soft px-4 py-2.5 whitespace-pre-wrap text-ink">
                            {m.content}
                          </div>
                        )}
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
              placeholder={images.length ? "Ask about the images…" : "Add an image, then ask about it…"}
              leading={
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={slotsLeft === 0}
                  autoComplete="off"
                  aria-label="Attach images"
                  title={slotsLeft === 0 ? `${MAX_IMAGES_PER_SESSION} images per session` : "Attach images"}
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
                      {pending.length === 1 ? "1 image" : `${pending.length} images`} will be sent with
                      this message.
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
              <span>Paste or drop images anywhere · Not stored</span>
            </div>
          </div>
        </section>
      </div>

      {dragging && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-bg/80 backdrop-blur-sm">
          <div className="rounded-2xl border-2 border-dashed border-accent bg-card px-8 py-6 text-center shadow-card">
            <ImageIcon className="mx-auto mb-2 text-[28px] text-accent" />
            <p className="font-medium text-ink">
              {slotsLeft > 0 ? "Drop images to add them" : `This session already has ${MAX_IMAGES_PER_SESSION} images`}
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
