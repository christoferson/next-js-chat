# aws/docs/_manifest.md — Documentation Cache Manifest

Rules: every doc used for implementation MUST be listed here. Docs must match the
pinned library versions below. Update `Saved` date and `Status` when fetched/refreshed.

## Pinned versions (fill in after scaffold; keep in sync with package.json)
| Package | Pinned version |
|---|---|
| next | 16.2.10 |
| react / react-dom | 19.2.7 |
| next-auth (Auth.js) | 5.0.0-beta.31 |
| @aws-sdk/client-bedrock-runtime | 3.1085.0 |
| ws | 8.21.0 |
| aws-cdk-lib | 2.261.0 (cli aws-cdk 2.1130.0) |
| typescript | 5.9.3 |
| react-markdown / remark-gfm | 10.1.0 / 4.0.1 |

## Saved documentation
| # | Topic | Source URL | Saved | Version/date-stamp | Local path | Status |
|---|---|---|---|---|---|---|
| 1 | Nova 2 Sonic — overview, 8-min connection limit, regions, languages (⚠️ no JA) | https://docs.aws.amazon.com/nova/latest/nova2-userguide/using-conversational-speech.html + sonic-language-support.html + release-notes.html | 2026-07-11 | Nova 2 guide, May-2026 release notes | aws/docs/nova-sonic/overview-and-limits.md | SAVED |
| 1b | Nova 2 Sonic — input events schema | https://docs.aws.amazon.com/nova/latest/nova2-userguide/sonic-input-events.html | 2026-07-11 | Nova 2 guide | aws/docs/nova-sonic/input-events.md | SAVED |
| 1c | Nova 2 Sonic — output events schema, barge-in | https://docs.aws.amazon.com/nova/latest/nova2-userguide/sonic-output-events.html | 2026-07-11 | Nova 2 guide | aws/docs/nova-sonic/output-events.md | SAVED |
| 1d | Nova 2.5 Sonic — model card (ID `amazon.nova-2-5-sonic`, in-region only, quotas) + migration notes from sample CLI | https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-amazon-nova-2-5-sonic.html + https://github.com/christoferson/aws-nova-sonic-cli | 2026-12-13 | model launch 2026-10-05; CLI commit c98cf226 | aws/docs/nova-sonic/nova-2-5-sonic.md | SAVED |
| 2 | Nova 2 Sonic official Node.js sample (websocket-nodejs, verbatim source) | https://github.com/aws-samples/amazon-nova-samples/tree/main/speech-to-speech/amazon-nova-2-sonic/sample-codes/websocket-nodejs | 2026-07-11 | main branch 2026-07-11 | aws/docs/nova-sonic/sample-websocket-nodejs/ | SAVED |
| 3 | Bedrock Runtime — ConverseStream API + SDK v3 shapes | https://docs.aws.amazon.com/bedrock/latest/APIReference/API_runtime_ConverseStream.html + installed SDK dist-types | 2026-07-11 | SDK 3.1085.0 | aws/docs/bedrock-runtime/converse-stream.md | SAVED |
| 4 | Bedrock Runtime SDK v3 — InvokeModelWithBidirectionalStream (8-min stream, HTTP/2) | installed SDK dist-types + official sample | 2026-07-11 | SDK 3.1085.0 | aws/docs/bedrock-runtime/invoke-model-bidirectional.md | SAVED |
| 5 | Bedrock cross-region inference profiles (`global.` prefix semantics, IAM) | https://docs.aws.amazon.com/bedrock/latest/userguide/cross-region-inference.html | 2026-07-11 | fetched 2026-07-11 | aws/docs/bedrock-runtime/inference-profiles.md | SAVED |
| 5b | Reasoning effort via Converse — Claude adaptive thinking + output_config.effort, Nova 2 reasoningConfig, OpenAI pass-through | https://docs.aws.amazon.com/bedrock/latest/userguide/claude-messages-adaptive-thinking.html + nova2-userguide/extended-thinking.html + model-parameters-openai.html | 2026-12-13 | live docs + GPT/Grok model cards + live probe 2026-12-13 | aws/docs/bedrock-runtime/reasoning-effort.md | SAVED |
| 5d | Amazon Ergo-1.0 model card (IDs, text-only, 131K output, reasoning effort) + Converse probe | https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-amazon-ergo-1-0.html | 2026-12-13 | launch 2026-12-01; probe 2026-12-13 | aws/docs/bedrock-runtime/ergo-1-0.md | SAVED |
| 5c | Image input limits via Converse (formats, per-model size/count, token cost) | ImageBlock API ref + inference-api-restrictions.html + platform.claude.com vision + nova2-userguide multimodal | 2026-12-13 | live docs 2026-12-13 | aws/docs/bedrock-runtime/image-input.md | SAVED (+ live probe) |
| 5e | Bedrock Responses API on bedrock-mantle (base URLs, auth, IAM, store/state) | https://docs.aws.amazon.com/bedrock/latest/userguide/inference-responses-api.html | 2026-12-15 | live doc | aws/docs/bedrock-runtime/mantle-responses-api.md | SAVED |
| 5f | Bedrock Web Search built-in tool (Responses API params, citations, IAM) | https://docs.aws.amazon.com/bedrock/latest/userguide/web-search.html | 2026-12-15 | live doc | aws/docs/bedrock-runtime/web-search.md | SAVED |
| 5g | Document input via Converse (DocumentBlock fields/name rules, 5 docs x 4.5 MB) | https://docs.aws.amazon.com/bedrock/latest/APIReference/API_runtime_DocumentBlock.html + inference-api-restrictions.html | 2026-12-17 | live docs | aws/docs/bedrock-runtime/document-input.md | SAVED |
| 6 | ALB — idle timeout, header listener rules, fixed-response (via CDK constructs) | CDK API docs (ecs_patterns, elbv2) | 2026-07-11 | aws-cdk-lib 2.261.0 | aws/docs/cdk/constructs-used.md | SAVED |
| 7 | CloudFront — Distribution, LoadBalancerV2Origin, policies, custom headers | CDK cloudfront + cloudfront-origins READMEs | 2026-07-11 | aws-cdk-lib 2.261.0 | aws/docs/cdk/constructs-used.md | SAVED |
| 8 | CloudFront — origin-facing managed prefix list (name, per-region IDs) | https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/LocationsOfEdgeServers.html | 2026-07-11 | live doc | aws/docs/cloudfront/origin-security.md | SAVED |
| 8b | CloudFront + ALB request limits (64 GB body, 60s origin read timeout, ALB header limits) | https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/cloudfront-limits.html + ALB load-balancer-limits.html | 2026-12-13 | live docs 2026-12-13 | aws/docs/cloudfront/request-limits.md | SAVED |
| 9 | Cognito — self-signup disabled default, OAuth client, hosted domain, client secret | CDK cognito README | 2026-07-11 | aws-cdk-lib 2.261.0 | aws/docs/cdk/constructs-used.md | SAVED |
| 10 | Auth.js v5 — Cognito provider, AUTH_* env naming, trustHost, WS getToken | https://authjs.dev/getting-started/{installation,providers/cognito,deployment} + installed pkg | 2026-07-11 | next-auth 5.0.0-beta.31 / @auth/core 0.41.2 | aws/docs/auth/authjs-v5-cognito.md | SAVED |
| 11 | Next.js — custom server (App Router) | https://nextjs.org/docs/app/guides/custom-server | 2026-07-11 | Next 16.2.10 / 2026-06-23 | aws/docs/nextjs/custom-server.md | SAVED |
| 11b | Next.js — deploying (Node/Docker; standalone caveat) | https://nextjs.org/docs/app/getting-started/deploying | 2026-07-11 | Next 16.2.10 / 2026-06-23 | aws/docs/nextjs/deploying-docker.md | SAVED |
| 11c | ws — noServer upgrade routing, upgrade-time auth, ping/pong heartbeat | https://github.com/websockets/ws/blob/master/README.md | 2026-07-11 | ws 8.21.0 | aws/docs/nextjs/ws-library.md | SAVED |
| 11d | Web Audio — AudioWorklet process contract, node ctor, AudioContext sampleRate | MDN (AudioWorkletProcessor/process, AudioWorkletNode, AudioContext) | 2026-07-11 | MDN live; autoplay section added 2026-12-13 (Chrome autoplay blog + MDN Autoplay guide) | aws/docs/nextjs/web-audio-worklet.md | SAVED |
| 11f | Next.js proxyClientMaxBodySize (10MB default, silent truncation behind proxy.ts) | installed docs node_modules/next/dist/docs/.../proxyClientMaxBodySize.md | 2026-12-13 | Next 16.2.10 | aws/docs/nextjs/proxy-body-size.md | SAVED |
| 11e | react-markdown v10 props, security defaults, remark-gfm usage | https://github.com/remarkjs/react-markdown/blob/main/readme.md | 2026-12-13 | react-markdown 10.1.0 / remark-gfm 4.0.1 | aws/docs/nextjs/react-markdown.md | SAVED |
| 12 | ECS Fargate — task def, service, ALB integration (via ecs_patterns) | CDK API docs | 2026-07-11 | aws-cdk-lib 2.261.0 | aws/docs/cdk/constructs-used.md | SAVED |
| 13 | CDK — L2 constructs used (ECS, ALB, CloudFront, Cognito, ec2.Peer, ecs.Secret) | CDK API docs v2 | 2026-07-11 | aws-cdk-lib 2.261.0 | aws/docs/cdk/constructs-used.md | SAVED |
| 14 | CodePipeline — CodeCommit source + CodeBuild + EcsDeployAction | CDK codepipeline_actions README | 2026-07-11 | aws-cdk-lib 2.261.0 | aws/docs/codepipeline/pipeline-ecs.md | SAVED |