// Barge-in test: ask q1; once assistant audio starts arriving, speak q2 over it.
// PASS if we receive turnEnd(reason: "interrupted").
import WebSocket from "ws";
import { readFileSync } from "node:fs";

function loadPcm(path) {
  const wav = readFileSync(path);
  return wav.subarray(wav.indexOf(Buffer.from("data")) + 8);
}
const q1 = loadPcm("./scripts/test-utterance.wav");
const q2 = loadPcm("./scripts/test-followup.wav");

const ws = new WebSocket("ws://localhost:3000/ws/voice");
let source = q1;
let off = 0;
let bargedIn = false;
const deadline = setTimeout(() => {
  console.log("TIMEOUT (120s)");
  process.exit(1);
}, 120000);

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
  } else if (msg.type === "audioOutput" && !bargedIn) {
    bargedIn = true;
    console.log("assistant audio playing - barging in with new speech");
    source = q2;
    off = 0;
  } else if (msg.type === "transcript" && msg.final) {
    console.log(`TRANSCRIPT ${msg.role}/final: ${msg.text}`);
  } else if (msg.type === "turnEnd") {
    console.log(`TURN END (${msg.reason})`);
    if (msg.reason === "interrupted") {
      clearTimeout(deadline);
      console.log("PASS - barge-in interrupted the assistant");
      ws.send(JSON.stringify({ type: "sessionEnd" }));
      setTimeout(() => process.exit(0), 500);
    }
  }
});

ws.on("error", (e) => {
  console.log("WS ERROR", e.message);
  process.exit(1);
});
