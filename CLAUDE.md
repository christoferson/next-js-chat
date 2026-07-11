# CLAUDE.md — Build Instructions & Conventions

This file governs how you (Claude) implement this project. Read `spec.md` for WHAT to
build; this file defines HOW to build it correctly and how to avoid API-inconsistency
errors.

## 0. Golden Rule: Verify Against Official Docs Before Coding

Do NOT write integration code from memory for any AWS service, SDK, or fast-moving
library. APIs drift between versions and cause deploy/runtime failures. Instead:

1. **Fetch the official documentation first.**
2. **Save it locally** under `aws/docs/` (see structure below).
3. **Implement strictly against the saved docs**, citing the file you relied on in code
   comments where non-obvious.
4. If a doc contradicts `spec.md`, STOP and flag it to the user before proceeding.

## 1. Documentation Fetch & Cache Workflow

### 1.1 Folder structure
```
aws/docs/
  nova-sonic/          # Nova 2 Sonic bidirectional API, event schema, samples
  bedrock-runtime/     # ConverseStream, InvokeModelWithBidirectionalStream, model ids
  ecs-fargate/         # task def, service, ALB integration
  alb/                 # listener rules, WebSocket, idle timeout, stickiness
  cloudfront/          # WebSocket support, cache policy for dynamic/WS origins
  cognito/             # user pool, app client, hosted UI, disable self-signup
  cdk/                 # relevant L2 construct references + versions used
  codepipeline/        # CodeCommit -> CodeBuild -> ECS deploy
  _manifest.md         # index: url, saved date, version/date-stamp for each doc
```

### 1.2 Required source docs (fetch at minimum)
- **Nova 2 Sonic**: Amazon Nova User Guide (Sonic section) + the official
  "Amazon Nova Sonic Speech-to-Speech Model Samples" repo. Capture:
  - bidirectional streaming event types (input & output events)
  - audio format requirements (input 16kHz PCM, output 24kHz PCM — verify)
  - turn-taking / VAD / barge-in configuration parameters
  - language / multilingual configuration params (manual + auto)
  - model id `amazon.nova-2-sonic-v1:0`
- **Bedrock Runtime (AWS SDK for JS v3)**: `ConverseStreamCommand` and
  `InvokeModelWithBidirectionalStreamCommand` — exact request/response/event shapes and
  the installed `@aws-sdk/client-bedrock-runtime` version.
- **Bedrock model access**: confirm the exact, currently-valid model IDs and that they
  require inference profiles or `global.` prefixes as configured in spec.
- **ALB**: WebSocket support, idle timeout config, stickiness.
- **CloudFront**: WebSocket pass-through + cache policy to disable caching and forward
  cookies/headers for dynamic and WS paths.
- **Cognito**: user pool creation, app client with OIDC, hosted UI domain, and how to
  **disable self-signup** (admin-create-only).
- **NextAuth (Auth.js v5)**: current Cognito provider setup (v5 API differs from v4).
- **AWS CDK**: construct APIs for the exact CDK version in `package.json`.

### 1.3 Manifest
Maintain `aws/docs/_manifest.md` with one row per saved doc:
`| topic | source URL | saved date | version/date-stamp | local path |`

### 1.4 Refresh policy
- If a doc in `aws/docs/` is missing for a feature you're implementing, fetch it first.
- If you encounter a runtime/deploy error that looks like an API mismatch, re-fetch the
  relevant doc, update the local copy + manifest, then fix the code.

## 2. Version Pinning
- Pin exact versions in `package.json` (no `^`/`~` on AWS SDK, NextAuth, CDK, `ws`,
  Next.js). Record the versions you pinned in `aws/docs/_manifest.md`.
- The docs you save MUST correspond to the pinned versions.

## 3. Implementation Order (build incrementally, verify each stage)
1. Scaffold Next.js (App Router, TS) + custom `server.js` serving Next + `ws`.
2. Fetch Bedrock + Nova Sonic docs → implement **text chat** (`/api/chat`, ConverseStream,
   SSE streaming) end-to-end. Verify streaming works.
3. Implement **voice bridge** (`/ws/voice`) against saved Nova Sonic docs: session start,
   audio in/out relay, transcripts, turn events, barge-in. Verify locally.
4. Client audio: AudioWorklet capture (16kHz PCM) + playback (24kHz PCM) + waveform/
   speaking indicator + EN/JA + auto toggle.
5. Auth: NextAuth v5 + Cognito; gate routes and WS upgrade.
6. Dockerfile (multi-stage, runs `node server.js`).
7. CDK infra: VPC, ECS Fargate, ALB, CloudFront, Cognito, IAM, Secrets, CI/CD.
8. Wire CI/CD (CodeCommit → CodePipeline → CodeBuild → ECR → ECS).

## 4. Coding Conventions
- TypeScript everywhere; strict mode on.
- Server-only Bedrock calls (never expose AWS creds to the browser).
- All secrets from env / Secrets Manager — never hardcode.
- Keep audio buffering minimal to protect latency; document any buffer sizes.
- WS: implement ping/pong keepalive (CloudFront/ALB long-connection safety).
- Validate the requested text model against the allow-list from env.
- Never persist audio or conversation content (v1 requirement).

## 5. Error-Prevention Checklist (run before declaring a stage done)
- [ ] Did I fetch and save the relevant official doc(s) to `aws/docs/`?
- [ ] Do my API calls match the saved doc's exact request/response/event schema?
- [ ] Are model IDs exactly as specified and access-enabled in us-east-1?
- [ ] Are SDK/library versions pinned and matched to the saved docs?
- [ ] Does WebSocket path work through ALB + CloudFront (not just locally)?
- [ ] Is the ALB idle timeout raised and keepalive implemented?
- [ ] Are IAM permissions least-privilege but sufficient for both Bedrock calls?

## 6. When Unsure
If the official docs are ambiguous or conflict with `spec.md`:
1. Do NOT guess.
2. Save what the docs actually say to `aws/docs/`.
3. Summarize the ambiguity and ask the user before implementing.