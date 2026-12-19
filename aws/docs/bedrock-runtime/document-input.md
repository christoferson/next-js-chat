# Document input via Converse (DocumentBlock)

Sources (fetched 2026-12-17):
- DocumentBlock: https://docs.aws.amazon.com/bedrock/latest/APIReference/API_runtime_DocumentBlock.html
- API restrictions: https://docs.aws.amazon.com/bedrock/latest/userguide/inference-api-restrictions.html
- conversation-inference-supported-models-features.html now redirects to "Models at a glance"
  (no per-feature table) — per-model document support NOT documented there.

## DocumentBlock (installed SDK matches: format, name, source, context?, citations?)
- `name` (required, 1–200 chars): only alphanumerics, whitespace (no more than one in a
  row), hyphens, parentheses, square brackets. Vulnerable to prompt injection — use a
  neutral name.
- `source` (required, union): we use `{ bytes }`.
- `format` (optional): `pdf | csv | doc | docx | xls | xlsx | html | txt | md`.
- `context`, `citations` (optional): citation generation config — unused here.

## Restrictions
- Images and documents only in `user` role messages.
- Documents only via Converse / ConverseStream (not InvokeModel).
- Up to 5 documents per request; each ≤ 4.5 MB. Claude 4+: the 4.5 MB limit doesn't
  apply to PDF. Nova: doesn't apply to PDF and DOCX. (We apply 4.5 MB to all — simpler,
  and keeps 5 base64 docs under the 32 MB proxy body limit.)
- Claude: max 100 PDF pages per request (600 with the 1M context window); Anthropic
  Messages endpoint max request 32 MB.

## Model support used in lib/models.ts (`documents` flag)
- On: Claude 5.x, Nova 2 Lite (long-standing Converse document chat support).
- Off until verified: GPT, Grok, Kimi, Ergo.
