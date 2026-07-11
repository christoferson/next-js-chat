"use client";

import { useEffect, useRef, useState } from "react";
import { useVoiceSession } from "./use-voice-session";

// Nova 2 Sonic supports EN but not JA (aws/docs/nova-sonic/overview-and-limits.md);
// JA stays visible but disabled until AWS adds it.
const JA_AVAILABLE = false;

function Waveform({ level, active }: { level: number; active: boolean }) {
  // Five bars scaled by mic RMS; simple but responsive speaking indicator.
  const heights = [0.4, 0.75, 1, 0.75, 0.4];
  const scaled = Math.min(1, level * 8);
  return (
    <div className="flex h-16 items-center justify-center gap-1.5" aria-hidden>
      {heights.map((h, i) => (
        <div
          key={i}
          className={`w-2 rounded-full transition-all duration-75 ${
            active ? "bg-emerald-500" : "bg-foreground/20"
          }`}
          style={{ height: `${8 + h * scaled * 48}px` }}
        />
      ))}
    </div>
  );
}

export default function VoiceClient() {
  const { state, start, stop } = useVoiceSession();
  const [language, setLanguage] = useState<"en" | "ja">("en");
  const [languageMode, setLanguageMode] = useState<"manual" | "auto">("manual");
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [state.transcript]);

  const running = state.status === "listening" || state.status === "connecting";

  return (
    <div className="mx-auto flex h-screen max-w-3xl flex-col p-4">
      <header className="flex items-center justify-between gap-4 border-b pb-3">
        <h1 className="text-lg font-semibold">Voice chat</h1>
        <div className="flex items-center gap-3 text-sm">
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={languageMode === "auto"}
              onChange={(e) => setLanguageMode(e.target.checked ? "auto" : "manual")}
              disabled={running}
            />
            Auto-detect
          </label>
          <div className="flex overflow-hidden rounded-md border">
            <button
              className={`px-3 py-1 ${language === "en" && languageMode === "manual" ? "bg-foreground text-background" : ""} disabled:opacity-40`}
              onClick={() => setLanguage("en")}
              disabled={running || languageMode === "auto"}
            >
              EN
            </button>
            <button
              className={`px-3 py-1 disabled:opacity-40`}
              onClick={() => setLanguage("ja")}
              disabled
              title="Japanese is not yet supported by Nova 2 Sonic"
            >
              JA
            </button>
          </div>
        </div>
      </header>

      {!JA_AVAILABLE && (
        <p className="mt-2 text-xs opacity-60">
          Japanese voice is not yet supported by the Nova 2 Sonic model; English is
          available now.
        </p>
      )}

      <div className="flex flex-col items-center gap-2 py-6">
        <Waveform
          level={state.assistantSpeaking ? 0.12 : state.micLevel}
          active={state.status === "listening"}
        />
        <p className="text-sm opacity-70">
          {state.status === "idle" && "Not connected"}
          {state.status === "connecting" && "Connecting…"}
          {state.status === "listening" &&
            (state.assistantSpeaking ? "Assistant speaking — talk to interrupt" : "Listening…")}
          {state.status === "error" && `Error: ${state.error}`}
        </p>
        {!running ? (
          <button
            className="rounded-full border px-6 py-2 font-medium hover:bg-foreground/5"
            onClick={() => start({ language, languageMode })}
          >
            Start conversation
          </button>
        ) : (
          <button
            className="rounded-full border border-red-500 px-6 py-2 font-medium text-red-500 hover:bg-red-500/10"
            onClick={stop}
          >
            Stop
          </button>
        )}
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto border-t py-4">
        {state.transcript.length === 0 && (
          <p className="text-center text-sm opacity-50">
            Live transcript will appear here.
          </p>
        )}
        {state.transcript.map((line, i) => (
          <div
            key={i}
            className={`max-w-[80%] whitespace-pre-wrap rounded-xl px-4 py-2 text-sm ${
              line.role === "user"
                ? "ml-auto bg-foreground text-background"
                : "mr-auto border"
            } ${line.final ? "" : "opacity-60"}`}
          >
            {line.text}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}
