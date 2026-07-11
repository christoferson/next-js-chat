# Nova 2 Sonic — Input Events (bidirectional API)

- Source: https://docs.aws.amazon.com/nova/latest/nova2-userguide/sonic-input-events.html
- Saved: 2026-07-11
- Model: amazon.nova-2-sonic-v1:0

## Required event ordering

1. `sessionStart` (inference config + turn detection)
2. `promptStart` (audio output format, voice, tools; assigns `promptName` used by ALL later events)
3. System prompt: `contentStart(TEXT, SYSTEM)` → `textInput` → `contentEnd`
4. (Optional, ONCE, before audio) conversation history: per message
   `contentStart(TEXT, USER|ASSISTANT)` → `textInput` → `contentEnd`
5. Audio: single `contentStart(AUDIO)` then continuous `audioInput` frames (~32ms each)
   sharing that `contentName` for the whole conversation
6. Close: `contentEnd` (audio) → `promptEnd` → `sessionEnd` — skipping any leaks resources

## Event schemas (verbatim)

### sessionStart
```json
{ "event": { "sessionStart": {
  "inferenceConfiguration": { "maxTokens": 2048, "topP": 0.9, "temperature": 0.7 },
  "turnDetectionConfiguration": { "endpointingSensitivity": "HIGH" | "MEDIUM" | "LOW" }
} } }
```
- endpointingSensitivity: HIGH = fast cutoff, MEDIUM = recommended default, LOW = patient.

### promptStart
```json
{ "event": { "promptStart": {
  "promptName": "<uuid>",
  "textOutputConfiguration": { "mediaType": "text/plain" },
  "audioOutputConfiguration": {
    "mediaType": "audio/lpcm",
    "sampleRateHertz": 8000 | 16000 | 24000,
    "sampleSizeBits": 16,
    "channelCount": 1,
    "voiceId": "matthew|tiffany|amy|olivia|lupe|carlos|ambre|florian|lennart|beatrice|lorenzo|tina|carolina|leo|kiara|arjun",
    "encoding": "base64",
    "audioType": "SPEECH"
  },
  "toolUseOutputConfiguration": { "mediaType": "application/json" },
  "toolConfiguration": { "tools": [] }
} } }
```

### contentStart — TEXT (system prompt / history / cross-modal)
```json
{ "event": { "contentStart": {
  "promptName": "<uuid>", "contentName": "<uuid>",
  "type": "TEXT",
  "interactive": false,           // true only for cross-modal text during live session
  "role": "SYSTEM" | "USER" | "ASSISTANT" | "SYSTEM_SPEECH",
  "textInputConfiguration": { "mediaType": "text/plain" }
} } }
```

### contentStart — AUDIO
```json
{ "event": { "contentStart": {
  "promptName": "<uuid>", "contentName": "<uuid>",
  "type": "AUDIO", "interactive": true, "role": "USER",
  "audioInputConfiguration": {
    "mediaType": "audio/lpcm", "sampleRateHertz": 16000,
    "sampleSizeBits": 16, "channelCount": 1,
    "audioType": "SPEECH", "encoding": "base64"
  }
} } }
```

### textInput / audioInput
```json
{ "event": { "textInput":  { "promptName": "...", "contentName": "...", "content": "string" } } }
{ "event": { "audioInput": { "promptName": "...", "contentName": "...", "content": "<base64 PCM>" } } }
```

### contentEnd / promptEnd / sessionEnd
```json
{ "event": { "contentEnd": { "promptName": "...", "contentName": "..." } } }
{ "event": { "promptEnd": { "promptName": "..." } } }
{ "event": { "sessionEnd": {} } }
```

(Tool contentStart/toolResult omitted — tools are out of scope v1.)

## Conversation history notes (for session renewal)

- History may be included ONCE, after system prompt, before audio streaming.
- Limits (June 2026 doc update): 50 KB per message, 200 KB total.
