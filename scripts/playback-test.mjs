// Unit test of the playback worklet ring buffer: chunk in -> samples out in order,
// silence on underrun, flush empties instantly, playing-state transitions posted.
import { readFileSync } from "node:fs";

const posted = [];
globalThis.sampleRate = 24000;
globalThis.AudioWorkletProcessor = class {
  constructor() {
    this.port = { postMessage: (m) => posted.push(m), onmessage: null };
  }
};
let ProcessorClass;
globalThis.registerProcessor = (_name, cls) => {
  ProcessorClass = cls;
};
eval(readFileSync("./public/audio-worklet/playback-processor.js", "utf8"));

const proc = new ProcessorClass();
const out = () => [[new Float32Array(128)]];

// 1) Underrun: no data -> silence, no "playing" transition
let o = out();
proc.process([], o);
const silent = o[0][0].every((v) => v === 0);

// 2) Feed 256 samples ramp 0..255 -> two blocks in order
const ramp = new Float32Array(256).map((_, i) => i / 256);
proc.port.onmessage({ data: { type: "chunk", samples: ramp.buffer } });
o = out();
proc.process([], o);
const firstOk = o[0][0][0] === 0 && Math.abs(o[0][0][127] - 127 / 256) < 1e-6;
o = out();
proc.process([], o);
const secondOk = Math.abs(o[0][0][0] - 128 / 256) < 1e-6;
const playingEvents = posted.filter((m) => m.type === "playing").map((m) => m.value);

// 3) Flush mid-buffer: fill again, flush, next block silent
proc.port.onmessage({ data: { type: "chunk", samples: ramp.slice().buffer } });
proc.port.onmessage({ data: { type: "flush" } });
o = out();
proc.process([], o);
const flushedSilent = o[0][0].every((v) => v === 0);

console.log({ silent, firstOk, secondOk, playingEvents, flushedSilent });
const ok = silent && firstOk && secondOk && flushedSilent && playingEvents[0] === true;
console.log(ok ? "PASS" : "FAIL");
process.exit(ok ? 0 : 1);
