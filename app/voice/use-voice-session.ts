"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// Client side of the /ws/voice protocol (spec §8) + Web Audio capture/playback
// per aws/docs/nextjs/web-audio-worklet.md.

export type VoiceStatus = "idle" | "connecting" | "listening" | "error";

export interface TranscriptLine {
  role: "user" | "assistant";
  text: string;
  final: boolean;
}

export interface VoiceSessionState {
  status: VoiceStatus;
  error: string | null;
  micLevel: number; // 0..1 RMS from the capture worklet
  assistantSpeaking: boolean;
  transcript: TranscriptLine[];
}

export interface VoiceOptions {
  voiceId: string; // server/voices.ts; language is auto-detected by the model
}

function base64ToFloat32(b64: string): Float32Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const int16 = new Int16Array(bytes.buffer, 0, bytes.length >> 1);
  const out = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) out[i] = int16[i] / 0x8000;
  return out;
}

function int16ToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

export function useVoiceSession() {
  const [state, setState] = useState<VoiceSessionState>({
    status: "idle",
    error: null,
    micLevel: 0,
    assistantSpeaking: false,
    transcript: [],
  });

  const wsRef = useRef<WebSocket | null>(null);
  const captureCtxRef = useRef<AudioContext | null>(null);
  const playbackCtxRef = useRef<AudioContext | null>(null);
  const playbackNodeRef = useRef<AudioWorkletNode | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);

  const cleanup = useCallback(() => {
    wsRef.current?.close();
    wsRef.current = null;
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current = null;
    void captureCtxRef.current?.close();
    captureCtxRef.current = null;
    void playbackCtxRef.current?.close();
    playbackCtxRef.current = null;
    playbackNodeRef.current = null;
  }, []);

  useEffect(() => cleanup, [cleanup]);

  const stop = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "sessionEnd" }));
    }
    cleanup();
    setState((s) => ({ ...s, status: "idle", micLevel: 0, assistantSpeaking: false }));
  }, [cleanup]);

  const start = useCallback(
    async (opts: VoiceOptions) => {
      cleanup();
      setState({
        status: "connecting",
        error: null,
        micLevel: 0,
        assistantSpeaking: false,
        transcript: [],
      });

      try {
        // Autoplay policy (aws/docs/nextjs/web-audio-worklet.md): contexts must be
        // created and resumed synchronously inside the click, BEFORE any await. After
        // the getUserMedia permission prompt the user activation may have expired, and
        // a context created then stays "suspended" — silent playback, no capture.
        // Capture at native rate; the worklet downsamples to 16 kHz.
        const captureCtx = new AudioContext({ latencyHint: "interactive" });
        captureCtxRef.current = captureCtx;
        // Playback context pinned to 24 kHz to match Nova output — no resampling.
        const playbackCtx = new AudioContext({ sampleRate: 24000 });
        playbackCtxRef.current = playbackCtx;
        const resumed = Promise.all([captureCtx.resume(), playbackCtx.resume()]);

        const micStream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
        });
        micStreamRef.current = micStream;

        // resume() stays pending if the browser refuses, so don't wait on it forever.
        await Promise.race([resumed, new Promise((r) => setTimeout(r, 1000))]);
        if (captureCtx.state !== "running" || playbackCtx.state !== "running") {
          throw new Error("Browser blocked audio playback. Click Start again to allow it.");
        }

        await captureCtx.audioWorklet.addModule("/audio-worklet/capture-processor.js");
        await playbackCtx.audioWorklet.addModule("/audio-worklet/playback-processor.js");

        const playbackNode = new AudioWorkletNode(playbackCtx, "playback-processor", {
          numberOfInputs: 0,
          numberOfOutputs: 1,
          outputChannelCount: [1],
        });
        playbackNode.connect(playbackCtx.destination);
        playbackNodeRef.current = playbackNode;
        playbackNode.port.onmessage = (e) => {
          if (e.data.type === "playing") {
            setState((s) => ({ ...s, assistantSpeaking: e.data.value }));
          }
        };

        const proto = location.protocol === "https:" ? "wss" : "ws";
        const ws = new WebSocket(`${proto}://${location.host}/ws/voice`);
        wsRef.current = ws;

        ws.onopen = () => {
          ws.send(
            JSON.stringify({ type: "sessionStart", voiceId: opts.voiceId })
          );
        };

        ws.onmessage = (evt) => {
          const msg = JSON.parse(evt.data);
          if (msg.type === "ready") {
            const source = captureCtx.createMediaStreamSource(micStream);
            const captureNode = new AudioWorkletNode(captureCtx, "capture-processor");
            source.connect(captureNode);
            captureNode.port.onmessage = (e) => {
              if (e.data.type === "audio") {
                if (ws.readyState === WebSocket.OPEN) {
                  ws.send(
                    JSON.stringify({
                      type: "audioInput",
                      audio: int16ToBase64(e.data.samples),
                    })
                  );
                }
              } else if (e.data.type === "level") {
                setState((s) => ({ ...s, micLevel: e.data.value }));
              }
            };
            setState((s) => ({ ...s, status: "listening" }));
          } else if (msg.type === "audioOutput") {
            const samples = base64ToFloat32(msg.audio);
            playbackNode.port.postMessage({ type: "chunk", samples: samples.buffer }, [
              samples.buffer,
            ]);
          } else if (msg.type === "transcript") {
            setState((s) => {
              const lines = [...s.transcript];
              const last = lines[lines.length - 1];
              // Replace a running non-final line from the same speaker; append otherwise.
              if (last && last.role === msg.role && !last.final) {
                lines[lines.length - 1] = { role: msg.role, text: msg.text, final: msg.final };
              } else {
                lines.push({ role: msg.role, text: msg.text, final: msg.final });
              }
              return { ...s, transcript: lines };
            });
          } else if (msg.type === "turnEnd" && msg.reason === "interrupted") {
            // Barge-in: flush queued audio immediately (docs: model outruns realtime).
            playbackNode.port.postMessage({ type: "flush" });
          } else if (msg.type === "error") {
            setState((s) => ({
              ...s,
              status: "error",
              error: msg.error?.message ?? "Voice session error",
            }));
          }
        };

        ws.onerror = () => {
          setState((s) =>
            s.status === "idle" ? s : { ...s, status: "error", error: "WebSocket error" }
          );
        };
        ws.onclose = () => {
          setState((s) => (s.status === "listening" ? { ...s, status: "idle" } : s));
        };
      } catch (err) {
        cleanup();
        setState((s) => ({
          ...s,
          status: "error",
          error: err instanceof Error ? err.message : String(err),
        }));
      }
    },
    [cleanup]
  );

  return { state, start, stop };
}
