# Amazon Ergo-1.0 — model card notes (fetched 2026-12-13)

Source: https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-amazon-ergo-1-0.html

- Open-weight MoE (1.1T total / 55B active), built for agentic coding and professional work;
  >400 output tokens/s on Bedrock. Launched 2026-12-01. ZDR + Zero Operator Access.
- **Model ID** `amazon.ergo-1.0`; **Geo** `us.amazon.ergo-1.0`; **Global** `global.amazon.ergo-1.0`.
  In-Region inference not supported (us-east-1 is a source Region for both profiles).
- **Input / output: Text / Text** — no image input.
- APIs: Responses, Chat Completions, **Converse**, InvokeModel; response streaming supported.
- Context window 1M tokens; **max output 131,072 tokens**.
- Reasoning: Chat Completions sample uses `reasoning_effort` "low | medium | high | xhigh |
  max ("none" returns 400)" and `max_completion_tokens=8192` — "reasoning uses part of
  this; keep >= 8192". Summarized reasoning supported.
- Pricing (Global CRIS, standard): $1.00 in / $3.00 out per 1M tokens.

## Live probe via Converse (2026-12-13, us-east-1, global profile)
- Plain call OK (response includes a `reasoningContent` block → reasoning on by default).
- `additionalModelRequestFields.reasoning.effort`: low, medium, high, xhigh, max → OK;
  `none` and invalid values → ValidationException.
- `maxTokens: 32000` OK.
- Image block → ValidationException: "This model doesn't support the image content block".

## In this app
lib/models.ts: `vision: false`, effort style `openai` (reasoning.effort, low → max),
max tokens 8,192–131,072 (default 16,384). Text page only; hidden from the image page and
/api/chat rejects images for it.
