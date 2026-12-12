// Voice bridge: browser WebSocket <-> Bedrock Nova 2.5 Sonic bidirectional stream.
// Event schemas per aws/docs/nova-sonic/{input-events,output-events}.md;
// SDK usage per aws/docs/bedrock-runtime/invoke-model-bidirectional.md.
import {
  BedrockRuntimeClient,
  InvokeModelWithBidirectionalStreamCommand,
  type InvokeModelWithBidirectionalStreamInput,
} from "@aws-sdk/client-bedrock-runtime";
import { NodeHttp2Handler } from "@smithy/node-http-handler";
import { randomUUID } from "node:crypto";
import type { WebSocket } from "ws";
import { DEFAULT_VOICE_ID, findVoice, type VoiceOption } from "./voices.js";

// ---------------------------------------------------------------------------
// Config

const AWS_REGION = process.env.AWS_REGION || "us-east-1";
const VOICE_MODEL_ID = process.env.BEDROCK_VOICE_MODEL_ID || "amazon.nova-2-5-sonic";
const INPUT_SAMPLE_RATE = Number(process.env.VOICE_INPUT_SAMPLE_RATE || 16000);
const OUTPUT_SAMPLE_RATE = Number(process.env.VOICE_OUTPUT_SAMPLE_RATE || 24000);
const SYSTEM_PROMPT =
  process.env.DEFAULT_SYSTEM_PROMPT || "You are a helpful general-purpose assistant.";

// Bedrock bidirectional streams close after 8 minutes (SDK doc). Renew with margin.
// VOICE_RENEWAL_AGE_MS override exists solely so tests can force early renewal.
const STREAM_MAX_MS = 8 * 60_000;
const RENEWAL_MARGIN_MS = 60_000;
const RENEWAL_AGE_MS = Number(
  process.env.VOICE_RENEWAL_AGE_MS || STREAM_MAX_MS - RENEWAL_MARGIN_MS
);

// Conversation-history replay limits on renewal (Nova 2 doc, June 2026): 50KB/message,
// 200KB total. Stay under with headroom.
const HISTORY_MAX_MESSAGE_BYTES = 48_000;
const HISTORY_MAX_TOTAL_BYTES = 180_000;

// Nova Sonic has no language parameter: it detects the spoken language from the audio
// and is steered by the system prompt (aws/docs/nova-sonic/nova-2-5-sonic.md). The
// polyglot voices (tiffany, matthew) also speak languages without a dedicated voice,
// e.g. Japanese (verified manually 2026-12-13).
// Gender hint per the sample CLI's default prompt: languages with grammatical gender
// agreement (French, Hindi, Spanish...) need it to match the voice.
function languageInstruction(voice: VoiceOption): string {
  const gender = voice.gender === "feminine" ? "female" : "male";
  return (
    ` You are speaking out loud with a ${gender} voice.` +
    " Always reply in the language the user is speaking, and do not mix in English" +
    " unless the user speaks English."
  );
}

// ---------------------------------------------------------------------------
// Client -> server message types (spec §8)

interface SessionStartMsg {
  type: "sessionStart";
  voiceId?: string; // one of server/voices.ts; defaults to tiffany
}
interface AudioInputMsg {
  type: "audioInput";
  audio: string; // base64 16kHz 16-bit mono PCM
}
interface InterruptMsg {
  type: "interrupt";
}
interface SessionEndMsg {
  type: "sessionEnd";
}
type ClientMsg = SessionStartMsg | AudioInputMsg | InterruptMsg | SessionEndMsg;

// ---------------------------------------------------------------------------
// Async input queue: the SDK pulls chunks from an AsyncIterable; WS events push.
// Pattern from the official sample (aws/docs/nova-sonic/sample-websocket-nodejs),
// reimplemented without rxjs.

class EventQueue {
  private items: unknown[] = [];
  private waiter: (() => void) | null = null;
  private closed = false;

  push(event: unknown): void {
    if (this.closed) return;
    this.items.push(event);
    this.waiter?.();
  }

  close(): void {
    this.closed = true;
    this.waiter?.();
  }

  asBedrockInput(): AsyncIterable<InvokeModelWithBidirectionalStreamInput> {
    const self = this;
    return {
      [Symbol.asyncIterator]() {
        return {
          async next() {
            while (self.items.length === 0) {
              if (self.closed) return { value: undefined, done: true as const };
              await new Promise<void>((resolve) => {
                self.waiter = resolve;
              });
              self.waiter = null;
            }
            const event = self.items.shift();
            return {
              value: { chunk: { bytes: new TextEncoder().encode(JSON.stringify(event)) } },
              done: false as const,
            };
          },
          async return() {
            self.closed = true;
            return { value: undefined, done: true as const };
          },
        };
      },
    };
  }
}

// ---------------------------------------------------------------------------
// Bedrock client (shared; HTTP/2 required for bidirectional streaming)

let bedrockClient: BedrockRuntimeClient | undefined;
function getClient(): BedrockRuntimeClient {
  if (!bedrockClient) {
    bedrockClient = new BedrockRuntimeClient({
      region: AWS_REGION,
      requestHandler: new NodeHttp2Handler({
        requestTimeout: 300_000,
        sessionTimeout: 300_000,
        disableConcurrentStreams: false,
        maxConcurrentStreams: 20,
      }),
    });
  }
  return bedrockClient;
}

// ---------------------------------------------------------------------------
// One Bedrock stream segment (a conversation spans several via renewal)

interface HistoryEntry {
  role: "USER" | "ASSISTANT";
  text: string;
}

class StreamSegment {
  readonly promptName = randomUUID();
  readonly audioContentName = randomUUID();
  readonly queue = new EventQueue();
  readonly startedAt = Date.now();
  closed = false;

  constructor(
    private readonly systemPrompt: string,
    private readonly voiceId: string,
    history: HistoryEntry[]
  ) {
    this.queue.push({
      event: {
        sessionStart: {
          inferenceConfiguration: { maxTokens: 1024, topP: 0.9, temperature: 0.7 },
          turnDetectionConfiguration: { endpointingSensitivity: "MEDIUM" },
        },
      },
    });
    this.queue.push({
      event: {
        promptStart: {
          promptName: this.promptName,
          textOutputConfiguration: { mediaType: "text/plain" },
          audioOutputConfiguration: {
            mediaType: "audio/lpcm",
            sampleRateHertz: OUTPUT_SAMPLE_RATE,
            sampleSizeBits: 16,
            channelCount: 1,
            voiceId: this.voiceId,
            encoding: "base64",
            audioType: "SPEECH",
          },
        },
      },
    });
    this.pushTextBlock("SYSTEM", this.systemPrompt);
    // History replay (renewal): allowed once, after system prompt, before audio.
    for (const entry of history) {
      this.pushTextBlock(entry.role, entry.text);
    }
    this.queue.push({
      event: {
        contentStart: {
          promptName: this.promptName,
          contentName: this.audioContentName,
          type: "AUDIO",
          interactive: true,
          role: "USER",
          audioInputConfiguration: {
            mediaType: "audio/lpcm",
            sampleRateHertz: INPUT_SAMPLE_RATE,
            sampleSizeBits: 16,
            channelCount: 1,
            audioType: "SPEECH",
            encoding: "base64",
          },
        },
      },
    });
  }

  private pushTextBlock(role: "SYSTEM" | "USER" | "ASSISTANT", content: string): void {
    const contentName = randomUUID();
    this.queue.push({
      event: {
        contentStart: {
          promptName: this.promptName,
          contentName,
          type: "TEXT",
          interactive: false,
          role,
          textInputConfiguration: { mediaType: "text/plain" },
        },
      },
    });
    this.queue.push({
      event: { textInput: { promptName: this.promptName, contentName, content } },
    });
    this.queue.push({
      event: { contentEnd: { promptName: this.promptName, contentName } },
    });
  }

  pushAudio(base64Audio: string): void {
    this.queue.push({
      event: {
        audioInput: {
          promptName: this.promptName,
          contentName: this.audioContentName,
          content: base64Audio,
        },
      },
    });
  }

  // Graceful close order per docs: audio contentEnd -> promptEnd -> sessionEnd.
  end(): void {
    if (this.closed) return;
    this.closed = true;
    this.queue.push({
      event: {
        contentEnd: { promptName: this.promptName, contentName: this.audioContentName },
      },
    });
    this.queue.push({ event: { promptEnd: { promptName: this.promptName } } });
    this.queue.push({ event: { sessionEnd: {} } });
    this.queue.close();
  }

  abort(): void {
    this.closed = true;
    this.queue.close();
  }

  get ageMs(): number {
    return Date.now() - this.startedAt;
  }
}

// ---------------------------------------------------------------------------
// Voice session: owns the WS connection, current segment, renewal, transcripts

interface NovaOutputEvent {
  event?: {
    completionStart?: object;
    completionEnd?: { stopReason?: string };
    userSpeechStart?: object;
    userSpeechEnd?: object;
    contentStart?: {
      contentId: string;
      type: string;
      role?: string;
      additionalModelFields?: string;
    };
    textOutput?: { contentId: string; content: string };
    audioOutput?: { content: string };
    contentEnd?: { contentId: string; type: string; stopReason?: string };
    usageEvent?: object;
  };
}

export class VoiceSession {
  private segment: StreamSegment | null = null;
  private history: HistoryEntry[] = [];
  private historyBytes = 0;
  private voice: VoiceOption = findVoice(DEFAULT_VOICE_ID)!;
  private ended = false;
  private renewTimer: NodeJS.Timeout | null = null;
  private renewing = false;
  private userSpeaking = false;
  private assistantResponding = false;
  // contentId -> role/stage for routing textOutput events of the active segment
  private textBlocks = new Map<string, { role: string; stage: string }>();

  constructor(private readonly ws: WebSocket) {}

  private send(payload: unknown): void {
    if (this.ws.readyState === this.ws.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  private sendError(code: string, message: string): void {
    this.send({ type: "error", error: { code, message } });
  }

  handleMessage(raw: string): void {
    let msg: ClientMsg;
    try {
      msg = JSON.parse(raw);
    } catch {
      this.sendError("bad_message", "Messages must be JSON");
      return;
    }
    switch (msg.type) {
      case "sessionStart":
        void this.start(msg);
        break;
      case "audioInput":
        if (typeof msg.audio === "string" && this.segment && !this.segment.closed) {
          this.segment.pushAudio(msg.audio);
        }
        break;
      case "interrupt":
        // Barge-in is handled by the model's own VAD once user audio arrives; playback
        // flush is client-side. Nothing to forward.
        break;
      case "sessionEnd":
        void this.stop();
        break;
      default:
        this.sendError("bad_message", "Unknown message type");
    }
  }

  private async start(msg: SessionStartMsg): Promise<void> {
    if (this.segment) {
      this.sendError("already_started", "Session already started");
      return;
    }
    const voice = findVoice(msg.voiceId ?? DEFAULT_VOICE_ID);
    if (!voice) {
      this.sendError("voice_unsupported", `Unknown voiceId "${msg.voiceId}"`);
      return;
    }
    this.voice = voice;
    await this.openSegment();
    this.send({ type: "ready" });
  }

  private systemPromptText(): string {
    return SYSTEM_PROMPT + languageInstruction(this.voice);
  }

  private async openSegment(): Promise<void> {
    const segment = new StreamSegment(this.systemPromptText(), this.voice.id, this.history);
    this.segment = segment;
    this.textBlocks.clear();
    this.scheduleRenewal(segment);

    // Run request + response pump in the background; it lives as long as the segment.
    void this.runSegment(segment);
  }

  private scheduleRenewal(segment: StreamSegment): void {
    if (this.renewTimer) clearTimeout(this.renewTimer);
    this.renewTimer = setTimeout(() => {
      void this.renew(segment);
    }, RENEWAL_AGE_MS);
  }

  // Transparent renewal (spec §4.2): open the replacement stream, then close the old
  // one. Client keeps sending audio; frames go to whichever segment is current.
  private async renew(oldSegment: StreamSegment): Promise<void> {
    if (this.ended || this.renewing || this.segment !== oldSegment) return;
    // Renewing mid-utterance would split the user's speech across streams and garble
    // the ASR; renewing mid-response would cut off the assistant's answer. Wait for
    // the turn to finish — unless we're about to hit the hard 8-minute wall.
    if (
      (this.userSpeaking || this.assistantResponding) &&
      oldSegment.ageMs < STREAM_MAX_MS - 15_000
    ) {
      this.renewTimer = setTimeout(() => void this.renew(oldSegment), 2_000);
      return;
    }
    this.renewing = true;
    try {
      console.log("[voice] renewing Bedrock stream (age %ds)", Math.round(oldSegment.ageMs / 1000));
      await this.openSegment();
      oldSegment.end();
    } catch (err) {
      console.error("[voice] renewal failed:", err);
      this.sendError("renewal_failed", "Voice session renewal failed");
      void this.stop();
    } finally {
      this.renewing = false;
    }
  }

  private async runSegment(segment: StreamSegment): Promise<void> {
    let response;
    try {
      response = await getClient().send(
        new InvokeModelWithBidirectionalStreamCommand({
          modelId: VOICE_MODEL_ID,
          body: segment.queue.asBedrockInput(),
        })
      );
    } catch (err) {
      console.error("[voice] Bedrock stream failed to open:", err);
      segment.abort();
      if (this.segment === segment) {
        this.sendError("bedrock_error", err instanceof Error ? err.message : String(err));
        void this.stop();
      }
      return;
    }

    try {
      for await (const item of response.body ?? []) {
        if (item.chunk?.bytes) {
          const parsed: NovaOutputEvent = JSON.parse(new TextDecoder().decode(item.chunk.bytes));
          // Only the current segment relays to the client; a segment being drained
          // during renewal still consumes its stream but stays silent.
          this.handleNovaEvent(parsed, this.segment === segment);
        } else {
          const errKey = Object.keys(item).find((k) => k !== "chunk");
          if (errKey) {
            console.error("[voice] in-stream error:", errKey, JSON.stringify(item));
            if (this.segment === segment) {
              this.sendError("bedrock_stream_error", errKey);
            }
          }
        }
      }
    } catch (err) {
      console.error("[voice] response stream error:", err);
      if (this.segment === segment && !this.ended) {
        // Stream died unexpectedly (e.g. hit the 8-min wall early) — renew now.
        void this.renew(segment);
      }
      return;
    }

    // Stream ended server-side. If it was the active segment and we didn't ask for it,
    // renew to keep the always-listening conversation alive.
    if (this.segment === segment && !this.ended && !segment.closed) {
      console.log("[voice] Bedrock stream closed by service; renewing");
      void this.renew(segment);
    }
  }

  private recordHistory(role: "USER" | "ASSISTANT", text: string): void {
    const trimmed = text.slice(0, HISTORY_MAX_MESSAGE_BYTES);
    const bytes = Buffer.byteLength(trimmed, "utf8");
    this.history.push({ role, text: trimmed });
    this.historyBytes += bytes;
    while (this.historyBytes > HISTORY_MAX_TOTAL_BYTES && this.history.length > 1) {
      const evicted = this.history.shift();
      if (evicted) this.historyBytes -= Buffer.byteLength(evicted.text, "utf8");
    }
  }

  private handleNovaEvent(parsed: NovaOutputEvent, relay: boolean): void {
    const ev = parsed.event;
    if (!ev) return;
    if (process.env.VOICE_DEBUG) {
      const key = Object.keys(ev)[0];
      const detail =
        key === "contentStart" || key === "contentEnd"
          ? ` ${JSON.stringify(ev[key as keyof typeof ev])}`
          : "";
      console.log(`[voice:debug] ${key}${detail}`);
    }

    if (ev.userSpeechStart) {
      this.userSpeaking = true;
      this.assistantResponding = true; // a response will follow this utterance
    } else if (ev.userSpeechEnd) {
      this.userSpeaking = false;
    } else if (ev.completionStart && relay) {
      this.send({ type: "turnStart" });
    } else if (ev.contentStart && ev.contentStart.type === "TEXT") {
      let stage = "";
      try {
        stage = ev.contentStart.additionalModelFields
          ? (JSON.parse(ev.contentStart.additionalModelFields).generationStage ?? "")
          : "";
      } catch {
        /* stage stays "" */
      }
      this.textBlocks.set(ev.contentStart.contentId, {
        role: ev.contentStart.role ?? "",
        stage,
      });
    } else if (ev.textOutput) {
      const block = this.textBlocks.get(ev.textOutput.contentId);
      if (!block) return;
      // On barge-in Nova emits a literal '{ "interrupted" : true }' text block —
      // a control marker, not a transcript (observed 2026-07-11).
      if (/^\s*\{\s*"interrupted"\s*:\s*true\s*\}\s*$/.test(ev.textOutput.content)) return;
      const isUser = block.role === "USER";
      const isFinal = block.stage === "FINAL";
      if (isFinal) {
        this.recordHistory(isUser ? "USER" : "ASSISTANT", ev.textOutput.content);
      }
      if (relay) {
        this.send({
          type: "transcript",
          role: isUser ? "user" : "assistant",
          final: isFinal,
          text: ev.textOutput.content,
        });
      }
    } else if (ev.audioOutput && relay) {
      this.send({ type: "audioOutput", audio: ev.audioOutput.content });
    } else if (ev.contentEnd) {
      if (ev.contentEnd.stopReason === "INTERRUPTED") {
        this.assistantResponding = false;
        // Barge-in: client must flush its playback queue immediately.
        if (relay) this.send({ type: "turnEnd", reason: "interrupted" });
      } else if (ev.contentEnd.type === "AUDIO" && ev.contentEnd.stopReason === "END_TURN") {
        // End of the assistant's spoken turn. (completionEnd only arrives at the end
        // of a whole completion cycle, far later — observed 2026-07-11.)
        this.assistantResponding = false;
        if (relay) this.send({ type: "turnEnd", reason: "endTurn" });
      }
      this.textBlocks.delete(ev.contentEnd.contentId);
    }
  }

  async stop(): Promise<void> {
    if (this.ended) return;
    this.ended = true;
    if (this.renewTimer) clearTimeout(this.renewTimer);
    this.segment?.end();
    this.segment = null;
  }
}

export function handleVoiceConnection(ws: WebSocket): void {
  const session = new VoiceSession(ws);
  ws.on("message", (data) => session.handleMessage(data.toString()));
  ws.on("close", () => void session.stop());
  ws.on("error", () => void session.stop());
}
