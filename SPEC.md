# spec.md — AI Voice & Text Chatbot (Nova 2.5 Sonic + Bedrock)

## 1. Overview
An internal, single-tenant AI assistant web app providing **bidirectional real-time voice**
conversation (primary) and **streaming text chat** (fallback). Built with Next.js (SSR)
on a custom Node server, deployed to AWS ECS Fargate behind an ALB, fronted by CloudFront.
Voice uses **Amazon Nova 2.5 Sonic** (`amazon.nova-2-5-sonic`) speech-to-speech; text uses
selectable Bedrock frontier models. Region: **us-east-1**.

Priorities (in order): (1) low-latency, always-listening voice; (2) streaming text chat.

## 2. Goals & Non-Goals
### Goals
- Real-time, always-listening bidirectional voice chat via Nova 2.5 Sonic.
- Barge-in / interruption support (user can talk over the assistant).
- Streaming token-by-token text chat via Bedrock Converse Stream.
- User picks mode (voice OR text) at session start (no mid-session switching for v1).
- Multilingual voice (incl. English and Japanese) via the model's automatic language
  detection; user-selectable voice (default Tiffany).
- Cognito-based authentication (OAuth) via NextAuth/Auth.js v5; admin-created users only.
- Configurable system prompt / persona (exposed via config, general-purpose default).
- Selectable text model (recent frontier models via global inference profiles; Converse API so models change without code changes).
- Image reasoning page (/vision): image sessions of up to 5 images (attach, drag & drop, paste), multi-turn questions about them, optional client-side resize, per-reply token/latency metrics; images held in memory only. Task presets planned next.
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
- All app routes and the WebSocket endpoint require an authenticated session
  (exception: `GET /api/health` for ALB health checks).

## 4. Architecture

### 4.1 High-level
```
Browser (Next.js React client)
  │  ├── HTTPS  (SSR pages, /api text streaming via SSE)
  │  └── WSS    (voice: raw PCM audio frames + control events)
  ▼
CloudFront (HTTPS/WSS termination, *.cloudfront.net domain, no caching on dynamic/WS)
  ▼
ALB (internet-facing, HTTP listener; locked to CloudFront via prefix list + secret header)
  ▼
ECS Fargate task: Next.js custom Node server
  ├── Next.js SSR + route handlers (text chat -> Bedrock ConverseStream)
  └── ws WebSocket server (voice bridge -> Bedrock Nova 2.5 Sonic
        InvokeModelWithBidirectionalStream)
  ▼
Amazon Bedrock (us-east-1)
  ├── amazon.nova-2-5-sonic                             (speech-to-speech)
  └── global.* inference profiles (Claude 5.x, Nova 2 Lite, GPT-6.3, Grok, Kimi)
      — text, selectable; list in lib/config.ts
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
- **Always-listening**: use Nova 2.5 Sonic **built-in turn-taking / VAD**; no push-to-talk.
- **Barge-in**: support interruption — when user speech is detected during assistant
  playback, stop local playback and honor the model's turn/interrupt events.
- **Session renewal**: Bedrock bidirectional streams have a **max session duration**
  (verify current Nova 2.5 Sonic limit in docs; original Sonic was ~8 min). The server
  bridge MUST transparently re-establish the Bedrock stream before/on expiry so an
  always-listening conversation continues without user-visible interruption.
- **Language**: Nova 2.5 Sonic has no language parameter — it detects the spoken
  language from the audio and is steered by the system prompt ("reply in the language
  the user is speaking"). No language selector in the UI. Polyglot voices (tiffany,
  matthew) speak every language, including Japanese.
- **Voice**: user picks a `voiceId` from a dropdown (default `tiffany`); the server
  validates it against the known voice list (`server/voices.ts`).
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
BEDROCK_VOICE_MODEL_ID=amazon.nova-2-5-sonic
BEDROCK_TEXT_MODEL_DEFAULT=global.anthropic.claude-sonnet-5-5
BEDROCK_TEXT_MODELS_ALLOWED=global.anthropic.claude-sonnet-5-5,global.anthropic.claude-opus-5-5,global.anthropic.claude-fable-5-2,global.anthropic.claude-haiku-5-5,global.amazon.nova-2-lite-v1:0,global.amazon.ergo-1.0,global.openai.gpt-6.3-astra,global.openai.gpt-6.2-sol,global.openai.gpt-6.1-terra,global.openai.gpt-6-luna,global.xai.grok-4.7,global.moonshotai.kimi-k3.1

# Persona / system prompt
DEFAULT_SYSTEM_PROMPT="You are a helpful general-purpose assistant."

# Auth (Auth.js v5 naming — verify exact names against saved Auth.js v5 docs)
AUTH_SECRET=...
AUTH_URL=https://<cloudfront-domain>
AUTH_TRUST_HOST=true            # REQUIRED behind CloudFront/ALB proxy
AUTH_COGNITO_ID=...
AUTH_COGNITO_SECRET=...
AUTH_COGNITO_ISSUER=https://cognito-idp.us-east-1.amazonaws.com/<userPoolId>

# Voice audio
VOICE_INPUT_SAMPLE_RATE=16000
VOICE_OUTPUT_SAMPLE_RATE=24000

# Origin protection (CloudFront -> ALB)
ORIGIN_VERIFY_HEADER_VALUE=...     # secret injected by CloudFront, checked at ALB
```
Secrets sourced from **AWS Secrets Manager / SSM Parameter Store** in the ECS task.

## 7. Frontend UX
- Landing → login (Cognito hosted UI) → mode selection: **Voice** or **Text**.
- **Voice screen**:
  - mic permission prompt, connect/disconnect controls.
  - **speaking indicator or simple waveform**.
  - live transcript (user + assistant).
  - voice dropdown (multilingual + single-language voices; default Tiffany).
  - barge-in works naturally (interrupt assistant by speaking).
  - stop button.
- **Text screen**:
  - streaming chat bubbles.
  - model selector dropdown (allow-listed models) + right-side settings drawer with the
    inference settings the selected model accepts (effort, max tokens, temperature, top P);
    remembered per model in the browser, re-validated server-side.
  - system prompt shown read-only (configurable via env for v1).
- Responsive but desktop-first. No PWA.

## 8. Backend Endpoints
- `GET /` — SSR app shell (auth-gated).
- `GET /api/health` — **unauthenticated** health check for ALB target group (200 JSON).
- `POST /api/chat` — text; streams Bedrock ConverseStream tokens (SSE/ReadableStream).
- `GET /api/models` — returns allowed text models for the selector.
- `WS /ws/voice` — voice bridge. Auth: the same-origin WS upgrade request carries the
  Auth.js session cookie — validate it server-side during upgrade; reject with 403 if
  invalid. Events:
  - Client→Server: `sessionStart`, `audioInput`, `sessionEnd`, `interrupt`.
  - Server→Client: `ready`, `audioOutput`, `transcript` (partial/final), `turnStart`,
    `turnEnd`, `error`.

## 9. Infrastructure (AWS CDK)
- **VPC** with public + private subnets, NAT. ECS tasks in private subnets.
- **ECS Fargate** service (start 1–2 tasks; internal scale is small).
- **ALB** (internet-facing — required for classic CloudFront origin — but locked down):
  - HTTP :80 listener (no custom domain/cert yet, so CloudFront→ALB is HTTP-only;
    viewer→CloudFront remains HTTPS. Acceptable for v1; revisit with custom domain).
  - **Security group restricted to the CloudFront managed prefix list**
    (`com.amazonaws.global.cloudfront.origin-facing`).
  - **Custom header verification**: CloudFront injects `X-Origin-Verify: <secret>`;
    ALB listener rule forwards only if header matches, else 403.
  - Target group health check → `/api/health`.
  - **Idle timeout raised** (e.g. 300s+) for long-lived WS; app sends WS ping/pong keepalive.
  - Sticky sessions enabled (defensive; WS stays on one task once connected).
  - (Alternative: CloudFront **VPC origins** with an internal ALB — optional; only if
    CDK support is verified during implementation.)
- **CloudFront distribution**:
  - Origin = ALB (HTTP origin protocol policy).
  - Free HTTPS via default `*.cloudfront.net` domain (no custom domain needed).
  - WebSocket pass-through enabled.
  - Caching DISABLED for dynamic paths (`/`, `/api/*`, `/ws/*`); forward all
    headers/cookies (AllViewer-style origin request policy) for auth + streaming.
- **ECR** repository.
- **Cognito** User Pool + App Client (OAuth, hosted UI), user pool domain.
  - **Self-signup disabled** (admin-created users only).
  - Callback/logout URLs reference the CloudFront distribution domain.
- **IAM task role** with least-privilege Bedrock `InvokeModel` /
  `InvokeModelWithBidirectionalStream` for the configured model IDs.
- **Secrets Manager / SSM** for secrets.
- **CloudWatch** log group + basic alarms.
- **VPC endpoint** for Bedrock runtime (optional, keeps traffic private).

### CI/CD
- CodeCommit repo (exists in target account) → CodePipeline:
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
3. Voice conversations continue seamlessly past the Bedrock stream session limit
   (transparent renewal; no user-visible drop).
4. Text mode: streaming responses; user can switch between Sonnet 4.5 and Sonnet 5.
5. No audio or conversation is persisted.
6. Deployed to ECS via CDK; reachable over HTTPS/WSS through CloudFront → ALB; direct
   ALB access without the origin-verify header is rejected; CI/CD pipeline builds and
   deploys on push.
7. System prompt configurable via env.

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
/aws/docs            # cached official docs (see CLAUDE.md) + _manifest.md
/infra               # AWS CDK app (VPC, ECS, ALB, CloudFront, Cognito, CI/CD)
Dockerfile
buildspec.yml
```