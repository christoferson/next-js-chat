"use client";

import { useEffect } from "react";
import { samplingDisabled, type ChatSettings, type ModelSpec, type RangeParam } from "@/lib/models";
import { CloseIcon } from "./icons";

// Right-side settings drawer (same pattern as streamlit-demo cmn/view/settings_dialog.py).
// Shows only the settings the selected model accepts; the server re-validates them
// (lib/inference.ts). Changes apply from the next message.

function RangeField({
  label,
  hint,
  range,
  value,
  onChange,
  format = (v) => String(v),
}: {
  label: string;
  hint?: string;
  range: RangeParam;
  value: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <label className="text-sm font-medium text-ink">{label}</label>
        <input
          type="number"
          aria-label={`${label} value`}
          min={range.min}
          max={range.max}
          step={range.step}
          value={value}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (Number.isFinite(n)) onChange(n);
          }}
          onBlur={() => onChange(Math.min(range.max, Math.max(range.min, value)))}
          className="w-24 rounded-md border border-line bg-bg-alt px-2 py-0.5 text-right text-sm text-ink tabular-nums"
        />
      </div>
      <input
        type="range"
        aria-label={label}
        min={range.min}
        max={range.max}
        step={range.step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-accent-solid"
      />
      <div className="flex justify-between text-xs text-muted tabular-nums">
        <span>{format(range.min)}</span>
        {hint && <span>{hint}</span>}
        <span>{format(range.max)}</span>
      </div>
    </div>
  );
}

export default function SettingsDrawer({
  open,
  onClose,
  spec,
  settings,
  onChange,
  onReset,
}: {
  open: boolean;
  onClose: () => void;
  spec: ModelSpec | undefined;
  settings: ChatSettings;
  onChange: (next: ChatSettings) => void;
  onReset: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const set = (patch: Partial<ChatSettings>) => onChange({ ...settings, ...patch });
  const noSampling = spec ? samplingDisabled(spec, settings) : false;

  return (
    <>
      {/* Backdrop */}
      <div
        aria-hidden
        onClick={onClose}
        className={`fixed inset-0 z-30 bg-black/20 transition-opacity dark:bg-black/40 ${
          open ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Model settings"
        aria-hidden={!open}
        inert={!open}
        className={`fixed top-0 right-0 z-40 flex h-dvh w-full max-w-sm flex-col border-l border-line bg-card shadow-card transition-transform duration-200 ${
          open ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="font-semibold text-ink">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="flex h-8 w-8 items-center justify-center rounded-md text-[16px] text-muted hover:bg-accent-soft hover:text-ink"
          >
            <CloseIcon />
          </button>
        </div>

        {spec && (
          <div className="flex-1 space-y-7 overflow-y-auto px-5 py-5">
            <div>
              <p className="text-xs font-semibold tracking-[0.08em] text-accent uppercase">
                {spec.provider || "Model"}
              </p>
              <p className="font-medium text-ink">{spec.label}</p>
              <p className="mt-0.5 font-mono text-xs break-all text-muted">{spec.id}</p>
            </div>

            {spec.effort && (
              <div>
                <p className="mb-1.5 text-sm font-medium text-ink">
                  {spec.effort.style === "nova" ? "Reasoning" : "Thinking effort"}
                </p>
                <div role="radiogroup" aria-label="Effort" className="flex flex-wrap gap-1.5">
                  {[undefined, ...spec.effort.levels].map((level) => {
                    const active = settings.effort === level;
                    return (
                      <button
                        key={level ?? "default"}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => set({ effort: level })}
                        className={`rounded-full border px-3 py-1 text-sm capitalize transition-colors ${
                          active
                            ? "border-accent-border bg-accent-soft font-medium text-accent"
                            : "border-line text-body hover:border-line-strong hover:text-ink"
                        }`}
                      >
                        {level ?? `Default (${spec.effort!.defaultLabel})`}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1.5 text-xs text-muted">
                  Higher effort reasons more deeply but is slower and uses more tokens.
                  {spec.effort.style === "claude" && " Thinking counts toward max tokens."}
                </p>
              </div>
            )}

            {spec.webSearch && (
              <div>
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="web-search" className="text-sm font-medium text-ink">
                    Web search
                  </label>
                  <button
                    id="web-search"
                    type="button"
                    role="switch"
                    aria-checked={settings.webSearch !== false}
                    onClick={() => set({ webSearch: settings.webSearch === false })}
                    className={`relative h-6 w-11 flex-none rounded-full transition-colors ${
                      settings.webSearch !== false ? "bg-accent-solid" : "bg-line-strong"
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                        settings.webSearch !== false ? "translate-x-5" : ""
                      }`}
                    />
                  </button>
                </div>
                <p className="mt-1.5 text-xs text-muted">
                  Lets the model search the web and cite sources. Results come from the Amazon
                  Bedrock web index only.
                </p>
              </div>
            )}

            {noSampling ? (
              <p className="rounded-lg border border-line bg-bg-alt px-3 py-2 text-xs text-muted">
                At high reasoning, {spec.label} manages max tokens, temperature and top P itself.
              </p>
            ) : (
              <>
                <RangeField
                  label="Max tokens"
                  hint={`default ${spec.maxTokens.default.toLocaleString()}`}
                  range={spec.maxTokens}
                  value={settings.maxTokens ?? spec.maxTokens.default}
                  onChange={(v) => set({ maxTokens: v })}
                  format={(v) => v.toLocaleString()}
                />
                {spec.temperature && (
                  <RangeField
                    label="Temperature"
                    hint={`default ${spec.temperature.default}`}
                    range={spec.temperature}
                    value={settings.temperature ?? spec.temperature.default}
                    onChange={(v) => set({ temperature: v })}
                  />
                )}
                {spec.topP && (
                  <RangeField
                    label="Top P"
                    hint={`default ${spec.topP.default}`}
                    range={spec.topP}
                    value={settings.topP ?? spec.topP.default}
                    onChange={(v) => set({ topP: v })}
                  />
                )}
              </>
            )}
          </div>
        )}

        <div className="flex items-center justify-between border-t border-line px-5 py-3">
          <button
            type="button"
            onClick={onReset}
            className="text-sm text-muted hover:text-ink"
          >
            Reset to defaults
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-accent-solid px-4 py-1.5 text-sm font-semibold text-white hover:brightness-110"
          >
            Done
          </button>
        </div>
      </aside>
    </>
  );
}

// One-line summary under the composer, e.g. "Effort high · 16,000 max tokens · Temp 0.7".
export function settingsSummary(spec: ModelSpec, s: ChatSettings): string {
  const parts: string[] = [];
  if (spec.effort) {
    const label = spec.effort.style === "nova" ? "Reasoning" : "Effort";
    parts.push(`${label} ${s.effort ?? spec.effort.defaultLabel}`);
  }
  if (!samplingDisabled(spec, s)) {
    parts.push(`${(s.maxTokens ?? spec.maxTokens.default).toLocaleString()} max tokens`);
    if (spec.temperature) parts.push(`Temp ${s.temperature ?? spec.temperature.default}`);
    if (spec.topP) parts.push(`Top P ${s.topP ?? spec.topP.default}`);
  }
  if (spec.webSearch) parts.push(`Web search ${s.webSearch === false ? "off" : "on"}`);
  return parts.join(" · ");
}
