// Unit test of the capture worklet's resampling math: shim the worklet globals,
// load the real processor file, feed a 440 Hz sine at 48 kHz, and check the 16 kHz
// output frequency and sample count.
import { readFileSync } from "node:fs";

const messages = [];
globalThis.sampleRate = 48000;
globalThis.AudioWorkletProcessor = class {
  constructor() {
    this.port = { postMessage: (m) => messages.push(m) };
  }
};
let ProcessorClass;
globalThis.registerProcessor = (_name, cls) => {
  ProcessorClass = cls;
};
eval(readFileSync("./public/audio-worklet/capture-processor.js", "utf8"));

const proc = new ProcessorClass();
const FREQ = 440;
const SECONDS = 1;
const BLOCK = 128;
let phase = 0;
for (let b = 0; b < (48000 * SECONDS) / BLOCK; b++) {
  const block = new Float32Array(BLOCK);
  for (let i = 0; i < BLOCK; i++) {
    block[i] = Math.sin(2 * Math.PI * FREQ * (phase++ / 48000)) * 0.5;
  }
  proc.process([[block]]);
}

const audioMsgs = messages.filter((m) => m.type === "audio");
const total = audioMsgs.reduce((n, m) => n + new Int16Array(m.samples).length, 0);
console.log(`output samples: ${total} (expect ~16000 for 1s)`);

// Estimate output frequency by zero-crossing count
const all = new Int16Array(total);
let off = 0;
for (const m of audioMsgs) {
  const arr = new Int16Array(m.samples);
  all.set(arr, off);
  off += arr.length;
}
let crossings = 0;
for (let i = 1; i < all.length; i++) {
  if ((all[i - 1] < 0) !== (all[i] < 0)) crossings++;
}
const estFreq = (crossings / 2) * (16000 / total);
console.log(`estimated freq: ${estFreq.toFixed(1)} Hz (expect ~440)`);

// Amplitude sanity: peak should be ~0.5 * 32767
let peak = 0;
for (const v of all) peak = Math.max(peak, Math.abs(v));
console.log(`peak: ${peak} (expect ~16384)`);

const ok =
  Math.abs(total - 16000) < 200 && Math.abs(estFreq - 440) < 5 && Math.abs(peak - 16384) < 500;
console.log(ok ? "PASS" : "FAIL");
process.exit(ok ? 0 : 1);
