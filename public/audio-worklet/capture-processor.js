// Mic capture worklet: mono-mix -> linear resample to 16 kHz -> Int16 frames.
// Runs at the context's native rate; resampling here avoids forcing a 16kHz
// AudioContext (unsupported in some browsers — aws/docs/nextjs/web-audio-worklet.md).

const TARGET_RATE = 16000;
const FRAME_SAMPLES = 512; // 32 ms at 16 kHz, matching Nova's expected cadence

class CaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / TARGET_RATE; // sampleRate is a worklet-scope global
    this.readPos = 0; // fractional read cursor into the incoming stream
    this.prevTail = 0; // last input sample of the previous block, for interpolation
    this.frame = new Int16Array(FRAME_SAMPLES);
    this.frameFill = 0;
  }

  process(inputs) {
    const channels = inputs[0];
    if (!channels || channels.length === 0) return true;

    // Mono mix
    const n = channels[0].length;
    const mono = new Float32Array(n);
    for (let c = 0; c < channels.length; c++) {
      const ch = channels[c];
      for (let i = 0; i < n; i++) mono[i] += ch[i];
    }
    if (channels.length > 1) {
      for (let i = 0; i < n; i++) mono[i] /= channels.length;
    }

    // RMS level for the waveform/speaking indicator
    let sumSq = 0;
    for (let i = 0; i < n; i++) sumSq += mono[i] * mono[i];
    this.port.postMessage({ type: "level", value: Math.sqrt(sumSq / n) });

    // Linear-interpolation resample. readPos is relative to index -1 = prevTail.
    while (this.readPos < n - 1) {
      const i = Math.floor(this.readPos);
      const frac = this.readPos - i;
      const s0 = i < 0 ? this.prevTail : mono[i];
      const s1 = mono[i + 1];
      const sample = s0 + (s1 - s0) * frac;
      const clamped = Math.max(-1, Math.min(1, sample));
      this.frame[this.frameFill++] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
      if (this.frameFill === FRAME_SAMPLES) {
        const copy = this.frame.slice();
        this.port.postMessage({ type: "audio", samples: copy.buffer }, [copy.buffer]);
        this.frameFill = 0;
      }
      this.readPos += this.ratio;
    }
    this.readPos -= n;
    this.prevTail = mono[n - 1];
    return true;
  }
}

registerProcessor("capture-processor", CaptureProcessor);
