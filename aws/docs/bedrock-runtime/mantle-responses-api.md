# Bedrock Responses API (bedrock-mantle) — fetched 2026-12-15

Source: https://docs.aws.amazon.com/bedrock/latest/userguide/inference-responses-api.html

- Responses API is on both endpoints. AWS: "Use bedrock-runtime for new applications. Use
  bedrock-mantle only when a model or capability that you require isn't available on
  bedrock-runtime."
  - runtime: `https://bedrock-runtime.{region}.amazonaws.com/openai/v1` (model = inference
    profile, e.g. `global.openai.gpt-6.2-sol`)
  - mantle: `https://bedrock-mantle.{region}.api.aws/v1` — path prefix varies by model; some
    are under `/openai/v1` (wrong prefix → "model `<id>` isn't supported on this route").
    Check the model card's Programmatic Access table. Model = model ID, e.g.
    `openai.gpt-6.2-sol` (GPT-6.2 Sol card: mantle base `/openai/v1`, in-Region us-east-1).
- **Auth:** "Amazon Bedrock API key (required for OpenAI SDK)" or "AWS credentials
  (supported for HTTP requests)" — i.e. IAM/SigV4 works for raw HTTP, not the plain OpenAI SDK.
- **IAM:** mantle inference authorizes `bedrock-mantle:CreateInference`.
- **State:** `store` defaults to **true** → Bedrock retains input + output for 30 days and
  allows `previous_response_id`. `store: false` → nothing retained, no previous_response_id
  (send full history each turn).
- Streaming: `stream: true` on POST `/responses` (OpenAI Responses streaming events).
- **IAM/SigV4 with the OpenAI SDK** (from installed `openai@7.74.0` types,
  `node_modules/openai/providers/bedrock/aws.d.ts`): `new OpenAI({ provider: bedrock({...}) })`
  with `import { bedrock } from "openai/providers/bedrock/aws"`. Without explicit
  credentials it prefers `AWS_BEARER_TOKEN_BEDROCK`, else the default AWS credential chain
  (AWS_PROFILE, SSO, ECS task role). `apiKey: null` disables the bearer fallback;
  `endpoint` defaults to `mantle`. Needs `@aws-sdk/credential-provider-node`,
  `@smithy/hash-node`, `@smithy/signature-v4` (pinned in package.json). Note: the separate
  `openai/bedrock` export (`BedrockOpenAI`) is bearer-token only.
- Mantle extras vs runtime: background (async) inference, server-side tools, Projects,
  `GET /models` (runtime has no /models).
