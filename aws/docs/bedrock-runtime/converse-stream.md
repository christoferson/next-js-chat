# Bedrock Runtime — ConverseStream (API + SDK JS v3)

- Sources:
  - https://docs.aws.amazon.com/bedrock/latest/APIReference/API_runtime_ConverseStream.html (saved 2026-07-11)
  - Installed SDK type defs: `@aws-sdk/client-bedrock-runtime@3.1085.0`
    `dist-types/commands/ConverseStreamCommand.d.ts` (authoritative for our pinned version)
- Applies to pinned version: @aws-sdk/client-bedrock-runtime@3.1085.0

## Operation

`POST /model/{modelId}/converse-stream` — IAM action required:
**`bedrock:InvokeModelWithResponseStream`** (NOT `InvokeModel`; note for CDK IAM policy).

`modelId` accepts a base model ID, an **inference profile ID** (our case:
`global.anthropic.claude-sonnet-5-5`, `global.anthropic.claude-opus-5-5`, ... — full list in lib/config.ts),
or various ARNs.

## Request (fields we use)

```jsonc
{
  "modelId": "<inference-profile-id>",        // URI param, required
  "messages": [
    { "role": "user" | "assistant",           // SDK also lists "system" in the enum,
      "content": [ { "text": "..." } ] }      // but system prompt goes in `system`
  ],
  "system": [ { "text": "..." } ],
  "inferenceConfig": {
    "maxTokens": 1000,
    "temperature": 0.5,
    "topP": 0.9,
    "stopSequences": []
  }
}
```

Other request fields exist (toolConfig, guardrailConfig, additionalModelRequestFields,
promptVariables, outputConfig, performanceConfig, serviceTier, requestMetadata) — unused in v1.

## Response — `response.stream` is an async iterable of union events

Each event object has exactly ONE of these keys:

| Event | Payload |
|---|---|
| `messageStart` | `{ role: "assistant" }` |
| `contentBlockStart` | `{ contentBlockIndex, start }` (tool use etc.; not emitted for plain text) |
| `contentBlockDelta` | `{ contentBlockIndex, delta: { text?, toolUse?, reasoningContent?, citation? } }` |
| `contentBlockStop` | `{ contentBlockIndex }` |
| `messageStop` | `{ stopReason: "end_turn" \| "tool_use" \| "max_tokens" \| "stop_sequence" \| "guardrail_intervened" \| "content_filtered", additionalModelResponseFields? }` |
| `metadata` | `{ usage: { inputTokens, outputTokens, totalTokens, ... }, metrics: { latencyMs }, ... }` |
| `internalServerException` (500) / `modelStreamErrorException` (424) / `validationException` (400) / `throttlingException` (429) / `serviceUnavailableException` (503) | in-stream error events |

Canonical consumption (from SDK docs):

```js
import { BedrockRuntimeClient, ConverseStreamCommand } from "@aws-sdk/client-bedrock-runtime";
const client = new BedrockRuntimeClient({ region: "us-east-1" });
const response = await client.send(new ConverseStreamCommand(input));
for await (const event of response.stream) {
  if (event.contentBlockDelta?.delta?.text) { /* token */ }
  if (event.messageStop) { /* stopReason */ }
}
```

## Request-time exceptions (thrown by `client.send`)

AccessDeniedException (403), ResourceNotFoundException (404), ModelTimeoutException (408),
ThrottlingException / ModelNotReadyException (429, SDK auto-retries ModelNotReady up to 5x),
ValidationException (400), ModelErrorException (424), InternalServerException (500),
ServiceUnavailableException (503).

## Notes

- "Amazon Bedrock doesn't store any text, images, or documents that you provide as
  content." — aligns with the v1 no-persistence requirement.
- The AWS CLI doesn't support streaming Bedrock ops; verify with SDK code, not CLI.
