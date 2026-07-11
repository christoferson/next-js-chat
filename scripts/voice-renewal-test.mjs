// Renewal test: ask a question, wait past forced renewal (VOICE_RENEWAL_AGE_MS=20000),
// then ask a follow-up that only makes sense with history ("What country is that city
// in?"). PASS if the post-renewal answer references France.
import WebSocket from "ws";
import { readFileSync } from "node:fs";

function loadPcm(path) {
  const wav = readFileSync(path);
  return wav.subarray(wav.indexOf(Buffer.from("data")) + 8);
}
const q1 = loadPcm("./scripts/test-utterance.wav"); // "What is the capital of France?"
const q2 = loadPcm("./scripts/test-followup.wav"); // "What country is that city in?"

const ws = new WebSocket("ws://localhost:3000/ws/voice");
let phase = "q1";
let assistantFinal = "";
const deadline = setTimeout(() => {
  console.log("TIMEOUT (150s) in phase", phase);
  process.exit(1);
}, 150000);

let source = q1;
let off = 0;

ws.on("open", () => {
  ws.send(JSON.stringify({ type: "sessionStart", language: "en", languageMode: "manual" }));
});

ws.on("message", (data) => {
  const msg = JSON.parse(data.toString());
  if (msg.type === "ready") {
    console.log("READY");
    setInterval(() => {
      if (ws.readyState !== WebSocket.OPEN) return;
      const frame =
        source && off < source.length ? source.subarray(off, off + 1024) : Buffer.alloc(1024);
      off += 1024;
      ws.send(JSON.stringify({ type: "audioInput", audio: frame.toString("base64") }));
    }, 32);
  } else if (msg.type === "transcript") {
    if (msg.final) console.log(`[${phase}] TRANSCRIPT ${msg.role}/final: ${msg.text}`);
    if (msg.role === "assistant" && msg.final) assistantFinal = msg.text;
  } else if (msg.type === "turnEnd" && msg.reason === "endTurn") {
    console.log(`[${phase}] turn ended`);
    if (phase === "q1") {
      phase = "waiting-renewal";
      console.log("waiting 30s (renewal forced at 20s)...");
      setTimeout(() => {
        phase = "q2";
        source = q2;
        off = 0;
        console.log("sending follow-up question");
      }, 30000);
    } else if (phase === "q2") {
      clearTimeout(deadline);
      const pass = /france/i.test(assistantFinal);
      console.log(pass ? "PASS - context survived renewal" : `FAIL - answer: ${assistantFinal}`);
      ws.send(JSON.stringify({ type: "sessionEnd" }));
      setTimeout(() => process.exit(pass ? 0 : 1), 500);
    }
  } else if (msg.type === "error") {
    console.log("ERROR:", JSON.stringify(msg));
  }
});

ws.on("error", (e) => {
  console.log("WS ERROR", e.message);
  process.exit(1);
});
