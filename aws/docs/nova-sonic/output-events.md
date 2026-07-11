# Nova 2 Sonic — Output Events (bidirectional API)

- Source: https://docs.aws.amazon.com/nova/latest/nova2-userguide/sonic-output-events.html
- Saved: 2026-07-11
- Model: amazon.nova-2-sonic-v1:0

## Response flow

`completionStart` (sessionId/promptName/completionId shared by all events of the cycle)
→ content blocks, each `contentStart` → content → `contentEnd`:

1. **ASR transcript** (user speech): contentStart `role:"USER"`,
   `additionalModelFields: "{\"generationStage\":\"FINAL\"}"` → `textOutput`
2. **Text response** (planned speech): contentStart `role:"ASSISTANT"`,
   `generationStage: SPECULATIVE` → `textOutput`
3. **Audio response**: contentStart `type:"AUDIO"`, `role:"ASSISTANT"` → repeated
   `audioOutput` (base64 24kHz PCM in our config, same contentId)
4. **Final transcript of what was actually spoken** (after completion or barge-in):
   contentStart `role:"ASSISTANT"`, `generationStage: FINAL` → `textOutput`

→ `completionEnd` with `stopReason`.

`usageEvent`s are interleaved throughout (token metrics; delta + total).

## Barge-in (verbatim semantics)

"When a user interrupts... Nova Sonic immediately stops generating speech, switches to
listening mode, and sends a content notification indicating the interruption has
occurred. Because Nova Sonic operates faster than real-time, some audio may have already
been delivered but not yet played. The interruption notification enables the client
application to clear its audio queue and stop playback immediately."
→ TEXT contentEnd arrives with `stopReason: "INTERRUPTED"` — relay to client, client
flushes playback queue.

## Event schemas (abbreviated; all events also carry sessionId/promptName/completionId)

```json
{ "event": { "completionStart": { "sessionId": "...", "promptName": "...", "completionId": "..." } } }

{ "event": { "contentStart": {
  "additionalModelFields": "{\"generationStage\":\"FINAL\"}" | "{\"generationStage\":\"SPECULATIVE\"}",
  "contentId": "...", "type": "TEXT", "role": "USER" | "ASSISTANT",
  "textOutputConfiguration": { "mediaType": "text/plain" } } } }

{ "event": { "textOutput": { "contentId": "...", "content": "string" } } }

{ "event": { "contentEnd": { "contentId": "...",
  "stopReason": "PARTIAL_TURN" | "END_TURN" | "INTERRUPTED", "type": "TEXT" } } }

{ "event": { "contentStart": { "contentId": "...", "type": "AUDIO", "role": "ASSISTANT",
  "audioOutputConfiguration": { "mediaType": "audio/lpcm", "sampleRateHertz": 24000,
    "sampleSizeBits": 16, "encoding": "base64", "channelCount": 1 } } } }

{ "event": { "audioOutput": { "contentId": "...", "content": "<base64 PCM>" } } }

{ "event": { "contentEnd": { "contentId": "...", "stopReason": "PARTIAL_TURN" | "END_TURN", "type": "AUDIO" } } }

{ "event": { "completionEnd": { "sessionId": "...", "promptName": "...", "completionId": "...", "stopReason": "END_TURN" } } }

{ "event": { "usageEvent": { "completionId": "...", "details": { "delta": {...}, "total": {...} },
  "totalInputTokens": 0, "totalOutputTokens": 0, "totalTokens": 0 } } }
```
