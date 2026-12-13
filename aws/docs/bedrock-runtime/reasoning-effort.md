# Reasoning / thinking effort via Converse (fetched 2026-12-13)

Sources:
- Claude adaptive thinking: https://docs.aws.amazon.com/bedrock/latest/userguide/claude-messages-adaptive-thinking.html
- Claude extended thinking (older models; Fable 5.x note): https://docs.aws.amazon.com/bedrock/latest/userguide/claude-messages-extended-thinking.html
- Nova 2 extended thinking: https://docs.aws.amazon.com/nova/latest/nova2-userguide/extended-thinking.html
- OpenAI on Bedrock (Converse mapping): https://docs.aws.amazon.com/bedrock/latest/userguide/model-parameters-openai.html

## Claude 5.x (Opus 5.5, Sonnet 5.5, Haiku 5.5, Fable 5.2)
Converse: put both inside `additionalModelRequestFields`:
```json
{ "thinking": { "type": "adaptive", "display": "summarized" },
  "output_config": { "effort": "low|medium|high|xhigh|max" } }
```
- **Adaptive thinking is ON by default on Claude 5+** — omitting `thinking` still thinks,
  and thinking tokens count toward `maxTokens` (hard limit on thinking + text). Our
  current `maxTokens: 4096` can truncate at higher effort.
- `effort` must be in `output_config`, not inside `thinking` (400: "Extra inputs are not
  permitted"). All five levels supported on these four models.
- Defaults: `medium` on Opus 5.5 and Haiku 5.5; `high` on Sonnet 5.5 and Fable 5.2.
- Thinking off: Opus 5.5 and Fable 5.x — impossible (`disabled`/`enabled` → 400).
  Sonnet 5.5 — `{"type":"between_tools"}` (no other fields; low/medium/high only).
  Haiku 5.5 — `{"type":"disabled"}` at high effort or below.
- `display`: `omitted` (default on Claude 5+, empty thinking text) | `summarized`
  (readable summary; not guaranteed to be returned). Not valid with disabled/between_tools.
- No temperature/top_p/top_k with thinking (we send none).
- Changing thinking mode invalidates prompt cache; changing effort mid-conversation
  needs the per-turn beta — a fresh request with a different top-level effort is fine
  for us (we don't use prompt caching).

## Amazon Nova 2 Lite
```json
{ "reasoningConfig": { "type": "enabled", "maxReasoningEffort": "low|medium|high" } }
```
- Default `type: "disabled"`.
- At `high`: temperature/topP/maxTokens must be UNSET (output can exceed 65K tokens).
- Reasoning returned as `reasoningContent` but the text is `[REDACTED]` — nothing to show.

## OpenAI GPT-6.x, xAI Grok 4.7, Moonshot Kimi K3.1
Converse: `additionalModelRequestFields: { "reasoning": { "effort": "<level>" } }`.
Sources: GPT-6.2 Sol model card (https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-openai-gpt-6-2-sol.html —
"on Converse, set `additionalModelRequestFields.reasoning.summary`"; max output 128K),
Grok 4.7 model card (https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-xai-grok-4-7.html —
"configure effort through the `reasoning` parameter: low, medium, high (default), xhigh").
The Kimi K3.1 model card URL returned no content.

**Verified live against Bedrock us-east-1, 2026-12-13** (Converse, global profiles):
| Model | `reasoning.effort` accepted | invalid value |
|---|---|---|
| GPT-6.3 Astra, 6.2 Sol, 6.1 Terra | low, medium, high, xhigh, max (6.2 Sol rejects `none`) | 400 |
| GPT-6 Luna | none, low, medium, high, xhigh, max | 400 |
| Grok 4.7 | none, low, medium, high, xhigh, max (error lists these) | 400 |
| Kimi K3.1 | none, low, medium, high, xhigh, max | 400 |
| Amazon Ergo 1.0 | low, medium, high, xhigh, max (`none` → 400) — see ergo-1-0.md | 400 |
- `minimal` is rejected by all of them.
- Grok output tokens: 186 at low vs 294 at xhigh on the same prompt (effort takes effect).
- maxTokens 16000 and 32000 accepted by all GPT-6.x, Grok 4.7, Kimi K3.1, Nova 2 Lite
  (the streamlit catalog's 4096 cap is conservative).
- New IDs verified working: `global.openai.gpt-6.2-sol`, `global.openai.gpt-6.1-terra`,
  `global.openai.gpt-6-luna`.
- App choice: offer `low|medium|high|xhigh|max` (common to all) + "Default" (field omitted).

## Streaming
Converse streams reasoning as `contentBlockDelta.delta.reasoningContent`
(`text` / `signature`), separate from `delta.text`.
