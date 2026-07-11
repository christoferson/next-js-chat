# Bedrock Runtime — InvokeModelWithBidirectionalStream (SDK JS v3)

- Sources:
  - Installed SDK type defs: `@aws-sdk/client-bedrock-runtime@3.1085.0`
    `dist-types/commands/InvokeModelWithBidirectionalStreamCommand.d.ts`
  - Official sample: aws/docs/nova-sonic/sample-websocket-nodejs/ (fetched 2026-07-11
    from aws-samples/amazon-nova-samples, speech-to-speech/amazon-nova-2-sonic/
    sample-codes/websocket-nodejs)
- Applies to pinned version: @aws-sdk/client-bedrock-runtime@3.1085.0

## Key facts (from SDK doc comment, verbatim)

- "The response is returned in a stream that **remains open for 8 minutes**. A single
  session can contain multiple prompts and responses from the model."
- Interruption (barge-in) is supported: "users interrupt the model's response with a
  new prompt, which will halt the response speech" while retaining context.
- IAM action: `bedrock:InvokeModelWithBidirectionalStream`.

## Request shape

```ts
new InvokeModelWithBidirectionalStreamCommand({
  modelId: "amazon.nova-2-sonic-v1:0",     // required
  body: asyncIterable,                      // AsyncIterable<{ chunk: { bytes: Uint8Array } }>
})
```

- `body` is an **AsyncIterable** of `{ chunk: { bytes } }` where bytes is the
  UTF-8-encoded JSON of one Nova Sonic input event (see nova-sonic/input-events.md).
- The SDK pulls from the iterable; the sample implements a queue + wake-signal
  iterator so events written asynchronously (from WS messages) are pushed on demand.

## Client configuration — HTTP/2 REQUIRED (from official sample)

```ts
import { NodeHttp2Handler } from "@smithy/node-http-handler";
const client = new BedrockRuntimeClient({
  region: "us-east-1",
  requestHandler: new NodeHttp2Handler({
    requestTimeout: 300000,
    sessionTimeout: 300000,
    disableConcurrentStreams: false,
    maxConcurrentStreams: 20,
  }),
});
```

## Response

`response.body` is an async iterable; each item is a union with exactly one key:
- `chunk.bytes` — Uint8Array; UTF-8 JSON of one Nova Sonic output event
  (see nova-sonic/output-events.md)
- `internalServerException` / `modelStreamErrorException` (has originalStatusCode,
  originalMessage) / `validationException` / `throttlingException` /
  `modelTimeoutException` / `serviceUnavailableException` — in-stream errors

Request-time throws: AccessDenied, InternalServer, ModelError, ModelNotReady,
ModelStreamError, ModelTimeout, ResourceNotFound, ServiceQuotaExceeded,
ServiceUnavailable, Throttling, Validation.

## Sample-code patterns worth copying (client.ts)

- Per-session input queue with `Subject`-based wake signal; iterator `next()` awaits
  queue-signal vs close-signal race, returns `{done: true}` on close.
- Graceful close order: audio `contentEnd` → `promptEnd` → `sessionEnd` → mark inactive
  (sample inserts short waits between close events).
- Force-close path for errored sessions (skip close events, just tear down).
- Audio input chunks are base64'd Buffers inside `audioInput` events.
- Sample queues at most ~200 audio chunks and drops oldest when full.
