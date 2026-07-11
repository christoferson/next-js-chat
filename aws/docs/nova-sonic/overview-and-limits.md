# Nova 2 Sonic — Overview, Limits, Regions, Languages

- Sources (all saved 2026-07-11):
  - https://docs.aws.amazon.com/nova/latest/nova2-userguide/using-conversational-speech.html
  - https://docs.aws.amazon.com/nova/latest/nova2-userguide/sonic-language-support.html
  - https://docs.aws.amazon.com/nova/latest/nova2-userguide/release-notes.html (May 2026 entry)
  - https://github.com/aws-samples/amazon-nova-samples/tree/main/speech-to-speech (README)
- Model ID: `amazon.nova-2-sonic-v1:0` (announced Dec 2, 2025; May-2026 refresh was an
  in-place update, no API/model-ID change).

## Regions (as of May 2026 release notes)

Generally available: **US East (N. Virginia)** ✅ (our region), US West (Oregon),
Asia Pacific (Tokyo), Europe (Stockholm). (Plus Amazon-Connect-only regions.)

## Connection limit / session renewal (critical for always-listening)

- **"Connection limit of 8 minutes, with connection renewal and session continuation
  pattern available in code samples."** (using-conversational-speech.html)
- Samples repo: "Serverless Nova 2 Sonic Chat" features "automatic resume for
  conversations exceeding 8 minutes".
- Conversation history replay limits (doc-history, June 22 2026): **50 KB per message,
  200 KB total** — constrains how much history we can replay on renewal.
- Renewal pattern: keep transcripts (text) of the conversation; on renewal open a new
  bidirectional stream, resend system prompt, then replay conversation history as
  contentStart/textInput/contentEnd blocks with USER/ASSISTANT roles (allowed once,
  after system prompt, before audio streaming begins — see input-events.md).

## Turn-taking / VAD / barge-in

- Built-in "intelligent turn-taking"; configured via `turnDetectionConfiguration.
  endpointingSensitivity: HIGH | MEDIUM | LOW` in sessionStart (MEDIUM recommended).
- Barge-in: model detects interruption, stops generating, sends contentEnd with
  `stopReason: "INTERRUPTED"` — client must clear its audio queue and stop playback
  (model generates faster than real-time, so queued audio must be flushed).

## Audio formats

- Input: `audio/lpcm`, sampleRateHertz 8000|16000|24000, 16-bit, mono, base64 → we use
  **16000** per spec.
- Output: `audio/lpcm`, sampleRateHertz 8000|16000|24000, 16-bit, mono, base64 → we use
  **24000** per spec.

## ⚠️ Language support — CONFLICT WITH spec.md

Official voice/language table (sonic-language-support.html, fetched 2026-07-11, parsed
from raw HTML to be sure):

| Language | Locale | Feminine | Masculine |
|---|---|---|---|
| English (US) | en-US | tiffany | matthew |
| English (UK) | en-GB | amy | - |
| English (Australia) | en-AU | olivia | - |
| English (India) | en-IN | kiara | arjun |
| French | fr-FR | ambre | florian |
| Italian | it-IT | beatrice | lorenzo |
| German | de-DE | tina | lennart |
| Spanish (US) | es-US | lupe | carlos |
| Portuguese | pt-BR | carolina | leo |
| Hindi | hi-IN | kiara | arjun |

- **Japanese (ja-JP) is NOT in the supported language list.** Verified by grepping the
  raw HTML: the only `ja-JP`-ish match is a hreflang link to the Japanese-translated doc
  page, not a supported language. Release notes through May 2026 add no new languages.
- Polyglot voices tiffany/matthew speak: English, French, Italian, German, Spanish,
  Portuguese, Hindi — no Japanese.
- Multilingual: automatic language detection and switching IS supported (among the
  supported languages), incl. code-switching within a sentence. There is no explicit
  per-session "language" config parameter in the event schema — language behavior comes
  from the voice selection + auto-detection; steer via system prompt.
- spec.md requires EN **and JA** for voice (manual + auto). → flagged to user 2026-07-11.
- **User decision (2026-07-11)**: build EN fully; keep JA visible in the UI but marked
  "unavailable (not supported by Nova 2 Sonic yet)"; enable later when AWS adds it.
