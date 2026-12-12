# Web Audio — AudioWorklet + AudioContext facts (client audio)

- Sources (saved 2026-07-11):
  - https://developer.mozilla.org/en-US/docs/Web/API/AudioWorkletProcessor/process
  - https://developer.mozilla.org/en-US/docs/Web/API/AudioWorkletNode/AudioWorkletNode
  - https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/AudioContext
  - Nova samples README note (aws/docs/nova-sonic caches)

## AudioWorkletProcessor.process()

- Signature: `process(inputs, outputs, parameters)` — called once per render quantum on
  the audio thread.
- `inputs[n][m]` = Float32Array of samples for input n, channel m; values in [-1, 1].
  Block size is currently **128 frames** but MUST NOT be hard-coded — check
  `channel.length` each call.
- `inputs[n]` is an EMPTY array if nothing is connected.
- Return `true` to keep the node alive (source/capture nodes); `false`/undefined lets
  the browser GC it. Missing return = false — subtle bug source.
- Messaging: `this.port.postMessage(data)` in the processor ↔ `node.port.onmessage` on
  the main thread. Transferables (ArrayBuffer) work.
- Uncaught error in process() → `processorerror` event, node silences permanently.

## AudioWorkletNode constructor

```js
await audioContext.audioWorklet.addModule("processor.js"); // must precede construction
const node = new AudioWorkletNode(ctx, "registered-name", {
  numberOfInputs: 1, numberOfOutputs: 1,
  outputChannelCount: [1],
  processorOptions: { /* structured-cloned to processor constructor */ },
});
```
- Secure context (HTTPS or localhost) required.

## AudioContext sample rate

- `new AudioContext({ sampleRate: 24000 })` requests a context rate; browsers resample
  to hardware internally. Throws NotSupportedError only for rates the implementation
  can't handle (typical support 8000–96000 Hz). Verify via `ctx.sampleRate`.
- `latencyHint: "interactive"` is the default and the right choice for voice.
- **Browser caveat from AWS sample README**: their samples force a 16kHz context, which
  Firefox historically couldn't do. Our design avoids this: capture at the context's
  native rate and downsample to 16kHz inside the worklet, so any capture rate works.
- getUserMedia + AudioContext require a user gesture / mic permission; contexts often
  start "suspended" — call `ctx.resume()` on user action.

## Design chosen for this app

- **Capture**: one AudioContext at default (hardware) rate → MediaStreamSource →
  capture worklet: mono-mix, linear-interpolation resample to 16 kHz, Int16 conversion,
  fixed 512-sample (32 ms) frames posted to main thread → base64 → WS `audioInput`.
- **Playback**: separate AudioContext at `sampleRate: 24000` → playback worklet holding
  a sample ring buffer; main thread posts decoded Int16→Float32 chunks; worklet fills
  output from buffer (silence on underrun). Barge-in flush = message that clears the
  buffer. Buffer target ~80 ms jitter margin.
- Waveform/speaking indicator: capture worklet also posts an RMS level per frame;
  playback worklet reports buffered-sample count for the "assistant speaking" state.

## Autoplay policy (fetched 2026-12-13)
Source: https://developer.chrome.com/blog/autoplay/ (Web Audio section) and
https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Autoplay

- Chrome: "If an `AudioContext` is created before the document receives a user gesture,
  it will be created in the "suspended" state" — "you will need to call `resume()` after
  the user gesture". It is also resumed if `start()` is called on an attached node after
  a gesture — **AudioWorkletNode has no start()**, so our playback context never
  auto-resumes.
- Patterns: create the context inside the click handler, or call `context.resume()` from
  the click handler. Check `context.state` (`running` / `suspended`) or listen for
  `statechange`.
- Firefox: `media.autoplay.block-webaudio` (default true) — audio contexts play only
  after sticky activation.
- Implication for use-voice-session.ts: create/resume both contexts synchronously in
  the click handler BEFORE awaiting getUserMedia — the permission prompt can outlast
  Chrome's transient activation, leaving contexts created after the await suspended
  (silent playback, no capture). Headless tests that pass
  `--autoplay-policy=no-user-gesture-required` mask this bug.
