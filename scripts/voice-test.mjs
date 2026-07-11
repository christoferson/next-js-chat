// E2E test of /ws/voice: send sessionStart + TTS speech PCM, expect ready,
// transcripts, and audioOutput chunks. (Temporary; deleted after verification.)
import WebSocket from "ws";
import { readFileSync } from "node:fs";

const wav = readFileSync("./scripts/test-utterance.wav");
const dataIdx = wav.indexOf(Buffer.from("data"));
const pcm = wav.subarray(dataIdx + 8);
console.log(`PCM payload: ${pcm.length} bytes (~${(pcm.length / 32000).toFixed(1)}s at 16kHz)`);

const ws = new WebSocket("ws://localhost:3000/ws/voice");
let audioChunks = 0;
let audioBytes = 0;
const deadline = setTimeout(() => {
  console.log("TIMEOUT (90s)");
  ws.terminate();
  process.exit(1);
}, 90000);

ws.on("open", () => {
  ws.send(JSON.stringify({ type: "sessionStart", language: "en", languageMode: "manual" }));
});

ws.on("message", (data) => {
  const msg = JSON.parse(data.toString());
  if (msg.type === "ready") {
    console.log("READY - streaming audio in 32ms frames");
    let off = 0; // 32ms at 16kHz 16-bit mono = 1024 bytes/frame
    const timer = setInterval(() => {
      if (ws.readyState !== WebSocket.OPEN) {
        clearInterval(timer);
        return;
      }
      // After the utterance, keep sending silence so VAD detects end of speech.
      const frame =
        off < pcm.length ? pcm.subarray(off, off + 1024) : Buffer.alloc(1024);
      off += 1024;
      ws.send(JSON.stringify({ type: "audioInput", audio: frame.toString("base64") }));
    }, 32);
  } else if (msg.type === "audioOutput") {
    audioChunks++;
    audioBytes += Buffer.from(msg.audio, "base64").length;
    if (audioChunks === 1) console.log("FIRST AUDIO CHUNK received");
    if (audioChunks % 25 === 0)
      console.log(`  ...${audioChunks} chunks, ~${(audioBytes / 48000).toFixed(1)}s`);
  } else if (msg.type === "transcript") {
    console.log(`TRANSCRIPT [${msg.role}${msg.final ? "/final" : ""}]: ${msg.text}`);
  } else if (msg.type === "turnEnd") {
    console.log(
      `TURN END (${msg.reason}) - audio: ${audioChunks} chunks, ${audioBytes} bytes (~${(audioBytes / 48000).toFixed(1)}s at 24kHz)`
    );
    if (msg.reason === "endTurn" && audioChunks > 0) {
      clearTimeout(deadline);
      ws.send(JSON.stringify({ type: "sessionEnd" }));
      setTimeout(() => {
        ws.close();
        console.log("PASS");
        process.exit(0);
      }, 500);
    }
  } else {
    console.log("EVENT:", JSON.stringify(msg).slice(0, 200));
  }
});

ws.on("error", (e) => {
  console.log("WS ERROR", e.message);
  process.exit(1);
});
