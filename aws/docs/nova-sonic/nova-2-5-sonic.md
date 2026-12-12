# Nova 2.5 Sonic — Model Card + Migration Notes (from Nova 2 Sonic)

Sources (fetched 2026-12-13):
- Model card: https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-amazon-nova-2-5-sonic.html
- Launch announcement (2026-10-05): https://aws.amazon.com/about-aws/whats-new/2026/10/amazon-nova-2.5-Sonic/
- Sample CLI (Python, Smithy SDK): https://github.com/christoferson/aws-nova-sonic-cli
  (commit c98cf226, 2026-12-04) — `sonic/common.py`, `nova_sonic.py`

## Model card (verbatim values)

| Field | Value |
|---|---|
| Model ID | `amazon.nova-2-5-sonic` |
| Geo inference ID | Not supported |
| Global inference ID | Not supported |
| Endpoint | `bedrock-runtime` — `https://bedrock-runtime.{region}.amazonaws.com` |
| API | `InvokeModelWithBidirectionalStream` only (not Converse / Invoke) |
| Regions (In-Region only) | us-east-1, us-west-2, eu-north-1, ap-northeast-1 |
| Input / output modalities | Speech + Text / Speech + Text |
| Context window | 256K tokens |
| Max output tokens | 64K |
| Default quota | 20 concurrent bidirectional sessions per account per Region |
| Launch / EOL no sooner than | 2026-10-05 / 2027-10-05 |
| Service tiers | Standard only |

Capabilities listed: speech-to-speech, tool use, asynchronous tool calling, cross-modal
(text + voice) input, polyglot voices, configurable turn detection, code-switching,
streaming transcripts, lower latency, more concise responses. Pricing same as Nova 2 Sonic.

## What this means for our implementation

- **Same event protocol as Nova 2 Sonic.** The sample CLI defaults to
  `amazon.nova-2-5-sonic` and documents switching back with
  `--model-id amazon.nova-2-sonic-v1:0` with no other code differences — sessionStart /
  promptStart (audioOutputConfiguration 24 kHz LPCM, voiceId) / contentStart / audioInput
  (16 kHz LPCM) / turnDetectionConfiguration.endpointingSensitivity are unchanged. Our
  cached schemas in `input-events.md` / `output-events.md` still apply.
- **No inference profile**: call the foundation model ID directly in-region (us-east-1).
  IAM resource: `arn:aws:bedrock:us-east-1::foundation-model/amazon.nova-2-5-sonic`.
- **Connection limit**: not restated on the model card; the user guide's 8-minute
  connection limit + session-continuation pattern still applies (sample CLI's
  `gallery/06_audio_with_session_continuation.py` uses the same 8-minute figure).
- **Language selection**: there is NO language parameter in the bidirectional API.
  The model detects the spoken language from audio and is steered by the system prompt;
  the sample CLI's default prompt says "Always reply in the language the user is
  speaking". We do the same and removed the UI language selector.
- **Japanese**: no dedicated Japanese voice in the list below, but the polyglot voices
  (tiffany, matthew — "speaks all supported languages") converse in Japanese —
  verified manually in the app 2026-12-13.
- **Languages / voices**: the sample's voice list (from sonic-language-support.html):
  Voices: matthew, tiffany (en-US, polyglot), amy (en-GB), olivia (en-AU),
  kiara/arjun (en-IN/hi-IN), ambre/florian (fr-FR), beatrice/lorenzo (it-IT),
  tina/lennart (de-DE), lupe/carlos (es-US), carolina/leo (pt-BR).
- Audio format (sample `common.py`): 16-bit signed LE mono LPCM, input 16 kHz,
  output 24 kHz.
