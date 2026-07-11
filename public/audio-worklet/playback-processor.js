// Playback worklet: ring buffer of Float32 samples fed from the main thread
// (decoded 24 kHz PCM from Nova). Context runs at 24 kHz so no resampling here.
// Underrun -> silence. "flush" empties the buffer instantly (barge-in).

const RING_CAPACITY = 24000 * 30; // 30 s — renewal/latency spikes never overflow this

class PlaybackProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ring = new Float32Array(RING_CAPACITY);
    this.readIdx = 0;
    this.writeIdx = 0;
    this.buffered = 0;
    this.wasPlaying = false;
    this.port.onmessage = (e) => {
      if (e.data.type === "chunk") {
        const samples = new Float32Array(e.data.samples);
        for (let i = 0; i < samples.length; i++) {
          if (this.buffered === RING_CAPACITY) break; // drop on overflow
          this.ring[this.writeIdx] = samples[i];
          this.writeIdx = (this.writeIdx + 1) % RING_CAPACITY;
          this.buffered++;
        }
      } else if (e.data.type === "flush") {
        this.readIdx = this.writeIdx;
        this.buffered = 0;
      }
    };
  }

  process(_inputs, outputs) {
    const out = outputs[0][0];
    if (!out) return true;
    const n = Math.min(out.length, this.buffered);
    for (let i = 0; i < n; i++) {
      out[i] = this.ring[this.readIdx];
      this.readIdx = (this.readIdx + 1) % RING_CAPACITY;
    }
    this.buffered -= n;
    // Notify main thread on playing/idle transitions for the speaking indicator.
    const playing = this.buffered > 0;
    if (playing !== this.wasPlaying) {
      this.wasPlaying = playing;
      this.port.postMessage({ type: "playing", value: playing });
    }
    return true;
  }
}

registerProcessor("playback-processor", PlaybackProcessor);
