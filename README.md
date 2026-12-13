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
- **Image reasoning** — a split-view page (`/vision`): add up to 5 images by attaching,
  dragging and dropping, or pasting, then hold a conversation about them with any model.
  Large images are auto-resized in the browser (optional), and each reply shows tokens and
  response time. Images stay in memory only.
- **Auth** — Amazon Cognito (admin-created users only) via Auth.js v5. Disabled locally.

See [`SPEC.md`](SPEC.md) for the full requirements and [`CLAUDE.md`](CLAUDE.md) for build
conventions.

## Architecture

```
Browser ──HTTPS / WSS──▶ CloudFront ──▶ ALB (CloudFront-only) ──▶ ECS Fargate task
                                                                   server.js
                                                                   ├─ Next.js (pages, /api/*)
                                                                   │   └─ /api/chat → Bedrock ConverseStream (SSE; text + images)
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
| `app/page.tsx` | Landing page — choose Voice, Text or Image reasoning |
| `app/voice/` | Voice UI, AudioWorklet capture (16 kHz PCM) and playback (24 kHz PCM) |
| `app/text/` | Text chat UI |
| `app/vision/` | Image reasoning UI (image stage + conversation) and browser-side image prep |
| `app/components/` | Shared UI: header, model picker, settings drawer, composer, markdown, chat-stream hook |
| `app/api/chat` | `POST` — streams a Converse reply as SSE (text + optional images on user turns) |
| `app/api/models` | `GET` — allowed text models, their inference settings, and the default |
| `app/api/health` | `GET` — unauthenticated ALB health check |
| `app/api/auth` | Auth.js routes |
| `auth.ts`, `proxy.ts` | Auth.js config and the route gate (Next.js 16 proxy) |
| `lib/config.ts` | Env-driven config (region, allow-list, system prompt) |
| `lib/models.ts` | Text model catalog: IDs + the settings each model accepts |
| `lib/inference.ts` | Builds the Converse request from a model + the user's settings |
| `lib/images.ts` | Image limits (formats, 5 per session, 3.75 MB each) shared by browser and server |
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
| `BEDROCK_TEXT_MODEL_DEFAULT` | first model in `lib/models.ts` | |
| `BEDROCK_TEXT_MODELS_ALLOWED` | every model in `lib/models.ts` | Comma-separated; requests for other models are rejected |
| `DEFAULT_SYSTEM_PROMPT` | general-purpose assistant | Used by voice and text |
| `AUTH_SECRET`, `AUTH_URL`, `AUTH_TRUST_HOST` | — | Auth.js v5; `AUTH_TRUST_HOST=true` is required behind CloudFront/ALB |
| `AUTH_COGNITO_ID`, `AUTH_COGNITO_SECRET`, `AUTH_COGNITO_ISSUER` | — | Cognito app client |
| `AUTH_DISABLED` | unset | `1` disables auth in development only |

### Text models

All text models use **global cross-region inference profiles** (`global.` prefix):

| Model | Settings in the panel |
|---|---|
| Claude Sonnet 5.5 (default), Opus 5.5, Fable 5.2, Haiku 5.5 | Thinking effort (low → max), max tokens (up to 64K) |
| Amazon Nova 2 Lite | Reasoning (off/low/medium/high), max tokens, temperature, top P — sampling is turned off at high reasoning |
| GPT-6.3 Astra, GPT-6.2 Sol, GPT-6.1 Terra, GPT-6 Luna, Grok 4.7, Kimi K3.1 | Thinking effort (low → max), max tokens (up to 32K) |
| Amazon Ergo 1.0 (text only — not offered on the image page) | Thinking effort (low → max), max tokens 8K–128K (default 16K) |

Open the panel with the tune icon in the chat toolbar (or the summary line under the
message box). Settings are remembered per model in the browser; the server re-checks
them and drops anything the model doesn't accept. Field shapes and verified values are
in `aws/docs/bedrock-runtime/reasoning-effort.md`.

To add or remove a model, edit **both** `lib/models.ts` (ID, label, accepted settings)
and `infra/lib/app-stack.ts` (`TEXT_MODELS_ALLOWED`, which scopes the task role's IAM
permissions). No other code changes are needed.

## Deployment

Infrastructure is AWS CDK in `infra/` (VPC, ECS Fargate, ALB locked to CloudFront by
prefix list + origin-verify header, CloudFront, Cognito, ECR, Secrets Manager, IAM) plus a
CodeCommit → CodePipeline → CodeBuild → ECS pipeline (`buildspec.yml`, `Dockerfile`).
First-time deployment steps are in [`infra/README.md`](infra/README.md).
