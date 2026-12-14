# CLAUDE.md — Build Instructions & Conventions

This file governs how you (Claude) implement this project. Read `spec.md` for WHAT to
build; this file defines HOW to build it correctly and how to avoid API-inconsistency
errors.

## Working Agreement (read first — overrides the rest of this file where they conflict)

1. **Plan first, always.** Before any non-trivial change — and every design or UI
   decision — present a short plan or options and wait for approval. Don't wait to be
   asked for the plan.
2. **State the task size up front** (trivial / small / medium / large) with a one-line
   estimate. A simple task must stay simple: no unrequested refactors, frameworks,
   extra features, or extra docs.
3. **Testing:** by default run only the typecheck and unit tests (`npm test`). Do NOT run
   integration tests (`npm run test:integration`), live Bedrock probes, or tests across
   all models unless the user asks. If more testing seems worthwhile, ask first.
4. **Docs:** fetch/cache official docs only when using a **new** external API or
   library feature not already covered in `aws/docs/` — never for trivial changes or
   changes unrelated to an external API. Ask first, listing the exact docs/APIs you want
   to fetch, and let the user decide.
5. **Minimal documentation:** don't update README/SPEC/manifest or write new doc files
   unless the change alters behaviour users or deployers rely on, or the user asks.
6. **Mid-task requests:** if the user sends new requirements while you're working,
   pause, confirm how they change the plan, then continue — don't silently redo work.
7. **15-minute cap:** no single task should take more than ~15 minutes of work. If it
   will (or already has), stop, report progress, and offer options before continuing.

## 0. Verify Against Official Docs for New APIs

Do NOT write integration code from memory for an AWS service, SDK, or fast-moving
library feature you haven't used here before. APIs drift between versions and cause
deploy/runtime failures. When (and only when) a change needs a new API — and after the
user approves per the Working Agreement:

1. **Fetch the official documentation first.**
2. **Save it locally** under `aws/docs/` (see structure below).
3. **Implement strictly against the saved docs**, citing the file you relied on in code
   comments where non-obvious.
4. If a doc contradicts `spec.md`, STOP and flag it to the user before proceeding.

## 1. Documentation Fetch & Cache Workflow

### 1.1 Folder structure
```
aws/docs/
  nova-sonic/          # Nova 2 Sonic bidirectional API, event schema, limits, samples
  bedrock-runtime/     # ConverseStream, InvokeModelWithBidirectionalStream, model ids
  ecs-fargate/         # task def, service, ALB integration
  alb/                 # listener rules, WebSocket, idle timeout, stickiness
  cloudfront/          # WebSocket support, cache policy, origin security (prefix list)
  cognito/             # user pool, app client, hosted UI, disable self-signup
  auth/                # Auth.js v5 (Cognito provider, AUTH_* envs, trustHost)
  nextjs/              # custom server pattern, Docker/standalone build for pinned version
  cdk/                 # relevant L2 construct references + versions used
  codepipeline/        # CodeCommit source, CodeBuild, ECS deploy
  _manifest.md         # index: url, saved date, version/date-stamp for each doc
```
(Non-AWS library docs are also cached here — the folder name is historical.)

### 1.2 Required source docs (fetch at minimum)
- **Nova 2 Sonic**: Amazon Nova User Guide (Sonic section) + the official
  "Amazon Nova Sonic Speech-to-Speech Model Samples" repo. Capture:
  - bidirectional streaming event types (input & output events)
  - audio format requirements (input 16kHz PCM, output 24kHz PCM — verify)
  - turn-taking / VAD / barge-in configuration parameters
  - language / multilingual configuration params (manual + auto)
  - **session/connection duration limits & renewal behavior** (needed for
    always-listening mode — spec requires transparent session renewal)
  - model id `amazon.nova-2-5-sonic` (Nova 2.5 Sonic; in-region only, no inference
    profile — see aws/docs/nova-sonic/nova-2-5-sonic.md)
- **Bedrock Runtime (AWS SDK for JS v3)**: `ConverseStreamCommand` and
  `InvokeModelWithBidirectionalStreamCommand` — exact request/response/event shapes and
  the installed `@aws-sdk/client-bedrock-runtime` version.
- **Bedrock model IDs / inference profiles**: model access is already enabled in the
  target account (us-east-1) — use the IDs exactly as configured in spec/env. Cache the
  model-ID + cross-region inference profile reference (`global.` prefix semantics).
- **ALB**: WebSocket support, idle timeout config, stickiness, header-based listener rules.
- **CloudFront**: WebSocket pass-through, cache/origin-request policies for dynamic
  paths, **origin security** (managed prefix list + custom origin header pattern).
- **Cognito**: user pool creation, app client with OIDC, hosted UI domain, and how to
  **disable self-signup** (admin-create-only).
- **Auth.js v5 (NextAuth)**: current Cognito provider setup, `AUTH_*` env var naming,
  and `trustHost`/proxy configuration (v5 API differs significantly from v4).
- **Next.js**: custom server (`server.js`) pattern + production Docker build guidance
  for the pinned Next version (standalone output interplay with custom servers).
- **AWS CDK**: construct APIs for the exact CDK version in `package.json`.
- **CodePipeline**: CodeCommit source action, CodeBuild project, ECS deploy action.
  (A CodeCommit repo already exists in the target account.)

### 1.3 Manifest
Maintain `aws/docs/_manifest.md` with one row per saved doc:
`| topic | source URL | saved date | version/date-stamp | local path |`

### 1.4 Refresh policy
- If a doc in `aws/docs/` is missing for a **new API** you're implementing, ask the user
  (listing the docs) before fetching it.
- If you encounter a runtime/deploy error that looks like an API mismatch, propose
  re-fetching the relevant doc; with approval, update the local copy + manifest, then fix.

## 2. Version Pinning
- Pin exact versions in `package.json` (no `^`/`~` on AWS SDK, NextAuth, CDK, `ws`,
  Next.js). Record the versions you pinned in `aws/docs/_manifest.md`.
- The docs you save MUST correspond to the pinned versions.

## 3. Implementation Order (build incrementally, verify each stage)
1. Scaffold Next.js (App Router, TS) + custom `server.js` serving Next + `ws`.
2. Fetch Bedrock + Nova Sonic docs → implement **text chat** (`/api/chat`, ConverseStream,
   SSE streaming) end-to-end. Verify streaming works.
3. Implement **voice bridge** (`/ws/voice`) against saved Nova Sonic docs: session start,
   audio in/out relay, transcripts, turn events, barge-in, **session renewal**. Verify
   locally.
4. Client audio: AudioWorklet capture (16kHz PCM) + playback (24kHz PCM) + waveform/
   speaking indicator + EN/JA + auto toggle.
5. Auth: Auth.js v5 + Cognito; gate routes and WS upgrade (session cookie validation);
   keep `/api/health` unauthenticated.
6. Dockerfile (multi-stage, runs `node server.js`).
7. CDK infra: VPC, ECS Fargate, ALB (locked to CloudFront prefix list + origin-verify
   header), CloudFront, Cognito, IAM, Secrets, CI/CD.
8. Wire CI/CD (CodeCommit → CodePipeline → CodeBuild → ECR → ECS).

## 4. Coding Conventions
- TypeScript everywhere; strict mode on.
- Server-only Bedrock calls (never expose AWS creds to the browser).
- All secrets from env / Secrets Manager — never hardcode.
- Keep audio buffering minimal to protect latency; document any buffer sizes.
- WS: implement ping/pong keepalive (CloudFront/ALB long-connection safety).
- Validate the requested text model against the allow-list from env.
- **Audio:** never stored — no disk, database or logs. Buffer in memory only as long as
  streaming needs it, then discard.
- **Conversation history (v1):** ephemeral — may be kept in server memory (lost on
  restart), never written to disk or a database yet. Durable storage (e.g. DynamoDB) is
  a planned later step.

## 5. Error-Prevention Checklist (for infra/deploy stages; skip for small app changes)
- [ ] For any new API, did I (with approval) fetch and save the official doc to `aws/docs/`?
- [ ] Do my API calls match the saved doc's exact request/response/event schema?
- [ ] Are model IDs exactly as configured in spec/env?
- [ ] Are SDK/library versions pinned and matched to the saved docs?
- [ ] Does WebSocket path work through ALB + CloudFront (not just locally)?
- [ ] Is the ALB idle timeout raised and keepalive implemented?
- [ ] Does voice session renewal survive the Bedrock stream duration limit?
- [ ] Is `/api/health` unauthenticated and wired as the ALB target group health check?
- [ ] Does auth work behind the proxy (Auth.js v5 `AUTH_TRUST_HOST` / naming verified)?
- [ ] Is direct-to-ALB access rejected (origin-verify header + prefix list)?
- [ ] Are IAM permissions least-privilege but sufficient for both Bedrock calls?

## 6. When Unsure
If the official docs are ambiguous or conflict with `spec.md`:
1. Do NOT guess.
2. Save what the docs actually say to `aws/docs/`.
3. Summarize the ambiguity and ask the user before implementing.