# Bedrock Web Search (built-in Responses API tool)

Source: https://docs.aws.amazon.com/bedrock/latest/userguide/web-search.html (saved 2026-12-15)

## Summary
- Server-side built-in tool: add `{ type: "web_search", ... }` to `tools` in a Responses API
  request. Bedrock runs Search/Fetch itself — no client tool loop.
- Endpoints: `bedrock-mantle` and `bedrock-runtime` (Responses API only, not Converse).
- Models: OpenAI GPT-5.4 and later frontier models (mantle + runtime); Amazon Ergo-1.0
  (runtime via cross-Region inference only). Commercial US Regions.
- Regions: us-east-1, us-east-2, us-west-2 (strictly regional; runs in the source Region).
- Languages: English, Spanish, French, German, Italian, Japanese.

## Tool parameters
```json
{
  "type": "web_search",
  "external_web_access": false,
  "search_context_size": "low | medium | high",
  "filters": { "allowed_domains": ["aws.amazon.com"], "blocked_domains": [] },
  "user_location": { "type": "approximate", "country": "US", "region": "...", "city": "...", "timezone": "IANA" }
}
```
- `external_web_access` defaults to `true`. Set `false` explicitly to keep retrieval inside
  the AWS boundary (Search = Bedrock index, Fetch = Bedrock cache). Leaving it `true` without
  the `bedrock-websearch:ExternalWebAccess` permission makes every Fetch fail silently (HTTP 200).
  `true` carries a data-exfiltration risk (model can encode data into fetched URLs).
- `search_context_size`: low ≤5, medium ≤11 (default), high ≤25 observations per Search call.
- `filters`: up to 100 allowed + 100 blocked domains; no scheme; subdomains match.
- `user_location.country`: ISO 3166-1 alpha-2 (`UK` rejected — use `GB`). Default: US.

## Output / citations
- Citations are `url_citation` annotations on `output_text` blocks:
  `{ type: "url_citation", title, url, start_index, end_index }` at
  `output[].content[].annotations[]`.
- Streaming: text via `response.output_text.delta`; each citation via
  `response.output_text.annotation.added` with `event.annotation` (`type`, `title`, `url`,
  `start_index`, `end_index`), plus `annotation_index`, `content_index`, `item_id`, `output_index`.
- A citation does not prove the page was fetched (may come from a Search snippet).
- Acceptable use: you MUST retain and display source citations/links shown to end users.

## IAM (prefix `bedrock-websearch`)
- `bedrock-websearch:InvokeSearch`, `bedrock-websearch:InvokeFetch` (granted by
  AmazonBedrockFullAccess).
- `bedrock-websearch:ExternalWebAccess` only needed for `external_web_access: true`.
- Resource ARNs / condition keys: see security-web-search.html (not cached).

## Data retention
- Prompts, generated queries and search results are not persisted by Web Search.
- Prompt/output retention otherwise follows Bedrock data retention (we use `store: false`).

## Pricing
- Separate Web Search pricing — see the Bedrock pricing page.
