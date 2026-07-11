# spec.md — AI Voice & Text Chatbot (Nova 2 Sonic + Bedrock)

## 1. Overview
An internal, single-tenant AI assistant web app providing **bidirectional real-time voice**
conversation (primary) and **streaming text chat** (fallback). Built with Next.js (SSR)
on a custom Node server, deployed to AWS ECS Fargate behind an ALB, fronted by CloudFront.
Voice uses **Amazon Nova 2 Sonic** (`amazon.nova-2-sonic-v1:0`) speech-to-speech; text uses
selectable Bedrock frontier models. Region: **us-east-1**.

Priorities (in order): (1) low-latency, always-listening voice; (2) streaming text chat.

## 2. Goals & Non-Goals
### Goals
- Real-time, always-listening bidirectional voice chat via Nova 2 Sonic.
- Barge-in / interruption support (user can talk over the assistant).
- Streaming token-by-token text chat via Bedrock Converse Stream.
- User picks mode (voice OR text) at session start (no mid-session switching for v1).
- English and Japanese support, with BOTH a manual EN/JA toggle AND auto-detect option.
- Cognito-based authentication (OAuth) via NextAuth; admin-created users only.
- Configurable system prompt / persona (exposed via config, general-purpose default).
- Selectable text model (Claude Sonnet 4.5 and Sonnet 5).
- Simple speaking indicator / waveform for voice.
- Deployable via AWS CDK with CodeCommit → CodePipeline CI/CD.
- CloudFront in front of ALB (provides HTTPS without a custom domain).

### Non-Goals (v1 — planned for later)
- RAG / Bedrock Knowledge Bases (future).
- Tool / function calling (future).
- Conversation persistence / history (ephemeral for now).
- Audio recording storage (discard after processing).
- Admin roles/UI (schema-ready, but only "regular user" active in v1).
- Mid-session mode switching, PWA/mobile-first.
- Compliance (HIPAA/GDPR/SOC2) — none required.

## 3. Users & Auth
- **Single tenant**, company-internal.
- **Auth: NextAuth (Auth.js v5) + Amazon Cognito** (OIDC/OAuth provider).
- **Admin-created users only** — self-signup DISABLED on the Cognito User Pool.
- Roles: model with a `role` claim (`user` default). Design for future `admin` via
  Cognito groups mapped into JWT claims. v1 only enforces authenticated `user` access.
- All app routes and the WebSocket endpoint require an authenticated session.

## 4. Architecture

### 4.1 High-level
```
Browser (Next.js React client)
  │  ├── HTTPS  (SSR pages, /api text streaming via SSE)
  │  └── WSS    (voice: raw PCM audio frames + control events)
  ▼
CloudFront (HTTPS/WSS termination, *.cloudfront.net domain, no caching on dynamic/WS)
  ▼
ALB (HTTP/WS to origin; raised idle timeout for long-lived WS)
  ▼
ECS Fargate task: Next.js custom Node server
  ├── Next.js SSR + route handlers (text chat -> Bedrock ConverseStream)
  └── ws WebSocket server (voice bridge -> Bedrock Nova 2 Sonic
        InvokeModelWithBidirectionalStream)
  ▼
Amazon Bedrock (us-east-1)
  ├── amazon.nova-2-sonic-v1:0                          (speech-to-speech)
  ├── global.anthropic.claude-sonnet-5                  (text, selectable)
  └── global.anthropic.claude-sonnet-4-5-20250929-v1:0  (text, selectable)
```

### 4.2 Voice data path (critical)
- **Client capture**: `getUserMedia` → `AudioWorklet` downsamples mic to **16 kHz, 16-bit
  PCM, mono**, chunks (~20–40 ms), base64-encodes, sends over WebSocket as `audioInput`
  events.
- **Server bridge**: Node server opens a Bedrock bidirectional stream per session using
  AWS SDK v3 `InvokeModelWithBidirectionalStreamCommand`. It forwards client audio input
  events and relays Nova Sonic output events (audio + transcripts) back over the WebSocket.
- **Playback**: Client receives **24 kHz PCM** output chunks, queues and plays via Web
  Audio API with a small jitter buffer.
- **Always-listening**: use Nova 2 Sonic **built-in turn-taking / VAD**; no push-to-talk.
- **Barge-in**: support interruption — when user speech is detected during assistant
  playback, stop local playback and honor the model's turn/interrupt events.
- **Language**: support BOTH modes via UI toggle:
  - Manual: user selects `en` or `ja`; pass as Nova Sonic config.
  - Auto: allow model auto-detection where supported.
  (Confirm exact Nova 2 Sonic config params during implementation; expose both paths.)
- **Audio is never persisted** — streamed and discarded.

### 4.3 Text data path
- Client posts messages to a Next.js route handler that calls Bedrock **ConverseStream**
  and streams tokens back via **SSE** (or ReadableStream) for live rendering.
- Selected model id passed per-request (validated against allow-list); system prompt
  injected server-side from config.

### 4.4 Why WebSocket (not WebRTC)
Bedrock bidirectional streaming must be server-side (SigV4). Browser↔server PCM over
WebSocket delivers the needed low latency without WebRTC's signaling/TURN complexity.
CloudFront and ALB both support WebSocket pass-through.

## 5. Tech Stack
- **Framework**: Next.js (App Router) + **custom Node server** (`server.js`) for SSR +
  WebSocket. TypeScript.
- **WebSocket lib**: `ws`.
- **AWS SDK**: `@aws-sdk/client-bedrock-runtime` v3
  (`ConverseStreamCommand`, `InvokeModelWithBidirectionalStreamCommand`).
- **UI**: React + **Tailwind CSS + shadcn/ui**. Lucide icons.
- **Audio**: Web Audio API + AudioWorklet (client-side PCM resampling).
- **Auth**: NextAuth (Auth.js v5), Cognito OIDC provider.
- **Infra**: AWS CDK (TypeScript).
- **CI/CD**: CodeCommit → CodePipeline → CodeBuild → ECR → ECS.
- **Observability**: CloudWatch Logs + basic container metrics (default, not a focus).

## 6. Configuration (env vars)
```
# Bedrock
AWS_REGION=us-east-1
BEDROCK_VOICE_MODEL_ID=amazon.nova-2-sonic-v1:0
BEDROCK_TEXT_MODEL_DEFAULT=global.anthropic.claude-sonnet-4-5-20250929-v1:0
BEDROCK_TEXT_MODELS_ALLOWED=global.anthropic.claude-sonnet-5,global.anthropic.claude-sonnet-4-5-20250929-v1:0

# Persona / system prompt
DEFAULT_SYSTEM_PROMPT="You are a helpful general-purpose assistant."

# Auth (Cognito via NextAuth)
COGNITO_CLIENT_ID=...
COGNITO_CLIENT_SECRET=...
COGNITO_ISSUER=https://cognito-idp.us-east-1.amazonaws.com/<userPoolId>
NEXTAUTH_URL=https://<cloudfront-domain>
NEXTAUTH_SECRET=...

# Voice audio
VOICE_INPUT_SAMPLE_RATE=16000
VOICE_OUTPUT_SAMPLE_RATE=24000
DEFAULT_VOICE_LANGUAGE=en          # user-selectable: en | ja
VOICE_LANGUAGE_MODE=manual         # manual | auto (user can toggle in UI)
```
Secrets sourced from **AWS Secrets Manager / SSM Parameter Store** in the ECS task.

## 7. Frontend UX
- Landing → login (Cognito hosted UI) → mode selection: **Voice** or **Text**.
- **Voice screen**:
  - mic permission prompt, connect/disconnect controls.
  - **speaking indicator or simple waveform**.
  - live transcript (user + assistant).
  - language control: EN/JA toggle + auto-detect toggle.
  - barge-in works naturally (interrupt assistant by speaking).
  - stop button.
- **Text screen**:
  - streaming chat bubbles.
  - model selector dropdown (Sonnet 4.5 / Sonnet 5).
  - system prompt shown read-only (configurable via env for v1).
- Responsive but desktop-first. No PWA.

## 8. Backend Endpoints
- `GET /` — SSR app shell (auth-gated).
- `POST /api/chat` — text; streams Bedrock ConverseStream tokens (SSE/ReadableStream).
- `GET /api/models` — returns allowed text models for the selector.
- `WS /ws/voice` — voice bridge; requires valid session token (passed as subprotocol or
  query param, validated server-side). Events:
  - Client→Server: `sessionStart`, `audioInput`, `sessionEnd`, `interrupt`.
  - Server→Client: `ready`, `audioOutput`, `transcript` (partial/final), `turnStart`,
    `turnEnd`, `error`.

## 9. Infrastructure (AWS CDK)
- **VPC** with public + private subnets, NAT.
- **ECS Fargate** service (start 1–2 tasks; internal scale is small).
- **ALB** (internal-facing to CloudFront origin):
  - HTTP/WS listener for CloudFront origin.
  - **Idle timeout raised** (e.g. 300s+) for long-lived WS; app sends WS ping/pong keepalive.
  - Sticky sessions enabled (defensive; WS stays on one task once connected).
- **CloudFront distribution**:
  - Origin = ALB.
  - Provides free HTTPS via default `*.cloudfront.net` domain (no custom domain needed).
  - WebSocket pass-through enabled.
  - Caching DISABLED for dynamic paths (`/`, `/api/*`, `/ws/*`); forward all headers/cookies
    for auth + streaming.
- **ECR** repository.
- **Cognito** User Pool + App Client (OAuth, hosted UI), user pool domain.
  - **Self-signup disabled** (admin-created users only).
- **IAM task role** with least-privilege Bedrock `InvokeModel` /
  `InvokeModelWithBidirectionalStream` for the configured model IDs.
- **Secrets Manager / SSM** for secrets.
- **CloudWatch** log group + basic alarms.
- **VPC endpoint** for Bedrock runtime (optional, keeps traffic private).

### CI/CD
- CodeCommit repo → CodePipeline:
  1. Source (CodeCommit)
  2. Build (CodeBuild: `docker build`, push to ECR, run tests/lint)
  3. Deploy (ECS rolling update)
- Dockerfile: multi-stage Node build, runs `node server.js`.

## 10. Latency Targets
- Voice: **near real-time / real-time preferred** (~<300–500 ms perceived turn latency).
  Small audio chunks, minimal server buffering, direct stream relay.
- Text: first token streaming ASAP.

## 11. Acceptance Criteria
1. Authenticated user (admin-provisioned) can log in via Cognito.
2. Voice mode: user speaks (always-listening), assistant responds in near real-time with
   audio + live transcript; barge-in works; EN and JA supported (manual + auto toggle).
3. Text mode: streaming responses; user can switch between Sonnet 4.5 and Sonnet 5.
4. No audio or conversation is persisted.
5. Deployed to ECS via CDK; reachable over HTTPS/WSS through CloudFront → ALB; CI/CD
   pipeline builds and deploys on push to CodeCommit.
6. System prompt configurable via env.

## 12. Future / Planned (design accordingly, don't build now)
- RAG via Bedrock Knowledge Bases (and/or migration to Bedrock AgentCore for text).
- Tool/function calling & agents.
- Conversation persistence (DynamoDB likely).
- Admin role & management UI.
- Mid-session mode switching, PWA.

## 13. Project Structure (suggested)
```
/app                 # Next.js App Router (pages, components)
/server              # custom server.js + WebSocket voice bridge
/lib                 # bedrock clients, audio utils, auth
/components/ui       # shadcn/ui
/audio-worklet       # PCM capture/resample worklet
/infra               # AWS CDK app (VPC, ECS, ALB, CloudFront, Cognito, CI/CD)
Dockerfile
buildspec.yml
```