"use client";

import { useEffect, useRef, useState } from "react";
import { MicIcon, SparkIcon, StopIcon } from "../components/icons";
import { useVoiceSession } from "./use-voice-session";

// Nova 2 Sonic supports EN but not JA (aws/docs/nova-sonic/overview-and-limits.md);
// JA stays visible but disabled until AWS adds it.
const JA_AVAILABLE = false;

type LanguageChoice = "auto" | "en" | "ja";

const LANGUAGES: { value: LanguageChoice; label: string; available: boolean }[] = [
  { value: "auto", label: "Auto", available: true },
  { value: "en", label: "English", available: true },
  { value: "ja", label: "日本語", available: JA_AVAILABLE },
];

function Orb({ level, mode }: { level: number; mode: "idle" | "listening" | "speaking" }) {
  // Bars + core scale follow mic RMS (or a steady level while the assistant talks).
  const heights = [0.45, 0.8, 1, 0.8, 0.45];
  const scaled = Math.min(1, level * 8);
  const live = mode !== "idle";
  const gradient =
    mode === "speaking"
      ? "from-pink to-accent-solid"
      : mode === "listening"
        ? "from-accent to-accent-solid"
        : "from-line-strong to-line";

  return (
    <div className="relative flex h-52 w-52 items-center justify-center" aria-hidden>
      {live && (
        <>
          <span className={`halo absolute h-36 w-36 rounded-full bg-gradient-to-br ${gradient}`} />
          <span
            className={`halo absolute h-36 w-36 rounded-full bg-gradient-to-br ${gradient}`}
            style={{ animationDelay: "1.2s" }}
          />
        </>
      )}
      <div
        className={`relative flex h-36 w-36 items-center justify-center gap-1.5 rounded-full bg-gradient-to-br shadow-card transition-transform duration-100 ${gradient}`}
        style={{ transform: `scale(${1 + scaled * 0.1})` }}
      >
        {heights.map((h, i) => (
          <span
            key={i}
            className={`w-1.5 rounded-full transition-all duration-75 ${live ? "bg-white" : "bg-white/60"}`}
            style={{ height: `${10 + h * scaled * 44}px` }}
          />
        ))}
      </div>
    </div>
  );
}

export default function VoiceClient() {
  const { state, start, stop } = useVoiceSession();
  const [choice, setChoice] = useState<LanguageChoice>("en");
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [state.transcript]);

  const running = state.status === "listening" || state.status === "connecting";
  const orbMode =
    state.status !== "listening" ? "idle" : state.assistantSpeaking ? "speaking" : "listening";

  const status =
    state.status === "connecting"
      ? { text: "Connecting…", dot: "bg-warn animate-pulse" }
      : state.status === "listening"
        ? state.assistantSpeaking
          ? { text: "Assistant speaking — talk to interrupt", dot: "bg-pink" }
          : { text: "Listening…", dot: "bg-success animate-pulse" }
        : state.status === "error"
          ? { text: `Error: ${state.error}`, dot: "bg-danger" }
          : { text: "Ready when you are", dot: "bg-muted" };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Stage */}
      <section className="glow-hero border-b border-line">
        <div className="mx-auto flex max-w-3xl flex-col items-center px-6 pt-6 pb-8">
          <div
            role="radiogroup"
            aria-label="Language"
            className="flex items-center gap-0.5 rounded-full border border-line bg-card p-0.5 text-sm"
          >
            {LANGUAGES.map(({ value, label, available }) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={choice === value}
                disabled={running || !available}
                title={available ? undefined : "Japanese is not yet supported by Nova 2 Sonic"}
                onClick={() => setChoice(value)}
                className={`rounded-full px-3.5 py-1 transition-colors disabled:cursor-not-allowed ${
                  choice === value
                    ? "bg-accent-soft font-medium text-accent"
                    : "text-muted enabled:hover:text-ink"
                } ${available ? "" : "opacity-45"}`}
              >
                {label}
              </button>
            ))}
          </div>

          <Orb level={state.assistantSpeaking ? 0.12 : state.micLevel} mode={orbMode} />

          <p className="mb-5 flex items-center gap-2 rounded-full border border-line bg-card px-3.5 py-1 text-sm text-body">
            <span className={`h-2 w-2 rounded-full ${status.dot}`} />
            {status.text}
          </p>

          {!running ? (
            <button
              type="button"
              className="flex items-center gap-2 rounded-full bg-accent-solid px-6 py-2.5 font-semibold text-white shadow-card transition hover:brightness-110"
              onClick={() =>
                start({
                  language: choice === "auto" ? "en" : choice,
                  languageMode: choice === "auto" ? "auto" : "manual",
                })
              }
            >
              <MicIcon className="text-[17px]" />
              Start conversation
            </button>
          ) : (
            <button
              type="button"
              className="flex items-center gap-2 rounded-full border border-danger/40 bg-danger-soft px-6 py-2.5 font-semibold text-danger transition hover:border-danger"
              onClick={stop}
            >
              <StopIcon className="text-[15px]" />
              End conversation
            </button>
          )}

          {!JA_AVAILABLE && (
            <p className="mt-4 text-xs text-muted">
              Japanese voice isn&apos;t supported by Nova 2 Sonic yet. English is available now.
            </p>
          )}
        </div>
      </section>

      {/* Transcript */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl px-6 py-6">
          <h2 className="mb-4 text-xs font-semibold tracking-[0.08em] text-muted uppercase">
            Transcript
          </h2>
          {state.transcript.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line-strong px-4 py-8 text-center text-sm text-muted">
              The live transcript will appear here once you start talking.
            </p>
          ) : (
            <div className="space-y-5">
              {state.transcript.map((line, i) =>
                line.role === "user" ? (
                  <div key={i} className="flex justify-end">
                    <div
                      className={`max-w-[85%] rounded-2xl rounded-br-md border border-accent-border bg-accent-soft px-4 py-2.5 whitespace-pre-wrap text-ink ${
                        line.final ? "" : "opacity-60"
                      }`}
                    >
                      {line.text}
                    </div>
                  </div>
                ) : (
                  <div key={i} className={`flex gap-3 ${line.final ? "" : "opacity-60"}`}>
                    <span className="mt-0.5 flex h-7 w-7 flex-none items-center justify-center rounded-lg bg-accent-soft text-[13px] text-accent">
                      <SparkIcon />
                    </span>
                    <div className="min-w-0 flex-1 pt-0.5 whitespace-pre-wrap text-body">
                      {line.text}
                    </div>
                  </div>
                )
              )}
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      </div>
    </div>
  );
}
