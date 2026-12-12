# next-js-chat — AI Voice & Text Assistant

An internal web app for talking to an AI assistant, either by **real-time voice** or by
**streaming text chat**, built on Amazon Bedrock.

- **Voice** — always-listening, speech-to-speech conversation with
  **Amazon Nova 2.5 Sonic** (`amazon.nova-2-5-sonic`). Supports barge-in (talk over the
  assistant), automatic language detection (English, Japanese and more), a choice of
  voices (default Tiffany), live transcripts, a speaking
  indicator, and transparent session renewal past the Bedrock stream duration limit.
- **Text** — token-by-token streaming chat over the Bedrock **Converse** API, with a model
  picker. Because Converse has one request shape for every model, switching models is a
  config change, not a code change.
- **Auth** — Amazon Cognito (admin-created users only) via Auth.js v5. Disabled locally.

See [`SPEC.md`](SPEC.md) for the full requirements and [`CLAUDE.md`](CLAUDE.md) for build
conventions.

## Architecture

```
Browser ──HTTPS / WSS──▶ CloudFront ──▶ ALB (CloudFront-only) ──▶ ECS Fargate task
                                                                   server.js
                                                                   ├─ Next.js (pages, /api/*)
                                                                   │   └─ /api/chat → Bedrock ConverseStream (SSE)
                                                                   └─ ws server  /ws/voice
                                                                       └─ Bedrock InvokeModelWithBidirectionalStream
```

A single custom Node server (`server.js`) serves Next.js and a `ws` WebSocket endpoint on
the same port. All Bedrock calls are server-side; the browser never sees AWS credentials.
No audio or conversation content is stored.

## Project layout

| Path | Purpose |
|---|---|
| `server.js` | Custom server: Next.js handler + `/ws/voice` upgrade (session-cookie auth, 30s ping keepalive) |
| `server/voice-bridge.ts` | Browser ⇄ Nova 2.5 Sonic relay: audio in/out, transcripts, barge-in, session renewal (compiled to `dist-server/`) |
| `app/page.tsx` | Landing page — choose Voice or Text |
| `app/voice/` | Voice UI, AudioWorklet capture (16 kHz PCM) and playback (24 kHz PCM) |
| `app/text/` | Text chat UI with model selector |
| `app/api/chat` | `POST` — streams a Converse reply as SSE |
| `app/api/models` | `GET` — allowed text models + default |
| `app/api/health` | `GET` — unauthenticated ALB health check |
| `app/api/auth` | Auth.js routes |
| `auth.ts`, `proxy.ts` | Auth.js config and the route gate (Next.js 16 proxy) |
| `lib/config.ts` | Env-driven config, including the text model list |
| `infra/` | AWS CDK app — see [`infra/README.md`](infra/README.md) |
| `aws/docs/` | Cached official docs the implementation is checked against |
| `scripts/` | Manual end-to-end test scripts (voice, renewal, barge-in, WS auth) |

## Running locally

Requirements: Node.js 22+, and AWS credentials with Bedrock access in `us-east-1`
(an `AWS_PROFILE` or the `AWS_*` env vars — the default credential chain is used).

```bash
npm ci
npm run dev          # compiles server/ then starts http://localhost:3000
```

Create `.env.local` (git-ignored) to skip Cognito locally:

```bash
AUTH_SECRET=any-long-random-dev-string
AUTH_TRUST_HOST=true
AUTH_DISABLED=1      # dev only — ignored when NODE_ENV=production
```

`AUTH_DISABLED=1` opens all pages, API routes and the voice WebSocket. To test real
Cognito login locally instead, remove it and set `AUTH_COGNITO_ID`,
`AUTH_COGNITO_SECRET`, `AUTH_COGNITO_ISSUER`, and allow `http://localhost:3000` as a
callback URL on the Cognito app client.

Other scripts: `npm run build`, `npm start` (production mode), `npm run typecheck`.

## Configuration

| Variable | Default | Notes |
|---|---|---|
| `AWS_REGION` | `us-east-1` | |
| `BEDROCK_VOICE_MODEL_ID` | `amazon.nova-2-5-sonic` | In-region only (no inference profile); `amazon.nova-2-sonic-v1:0` also works |
| `BEDROCK_TEXT_MODEL_DEFAULT` | first model in `lib/config.ts` | |
| `BEDROCK_TEXT_MODELS_ALLOWED` | list in `lib/config.ts` | Comma-separated; requests for other models are rejected |
| `DEFAULT_SYSTEM_PROMPT` | general-purpose assistant | Used by voice and text |
| `AUTH_SECRET`, `AUTH_URL`, `AUTH_TRUST_HOST` | — | Auth.js v5; `AUTH_TRUST_HOST=true` is required behind CloudFront/ALB |
| `AUTH_COGNITO_ID`, `AUTH_COGNITO_SECRET`, `AUTH_COGNITO_ISSUER` | — | Cognito app client |
| `AUTH_DISABLED` | unset | `1` disables auth in development only |

### Text models

All text models use **global cross-region inference profiles** (`global.` prefix):

Claude Sonnet 5.5 (default), Claude Opus 5.5, Claude Fable 5.2, Claude Haiku 5.5,
Amazon Nova 2 Lite, GPT-6.3 Astra, Grok 4.7, Kimi K3.1.

To add or remove a model, edit the list in **both** `lib/config.ts` (labels, allow-list)
and `infra/lib/app-stack.ts` (`TEXT_MODELS_ALLOWED`, which scopes the task role's IAM
permissions). No other code changes are needed.

## Deployment

Infrastructure is AWS CDK in `infra/` (VPC, ECS Fargate, ALB locked to CloudFront by
prefix list + origin-verify header, CloudFront, Cognito, ECR, Secrets Manager, IAM) plus a
CodeCommit → CodePipeline → CodeBuild → ECS pipeline (`buildspec.yml`, `Dockerfile`).
First-time deployment steps are in [`infra/README.md`](infra/README.md).
