# aws/docs/_manifest.md — Documentation Cache Manifest

Rules: every doc used for implementation MUST be listed here. Docs must match the
pinned library versions below. Update `Saved` date and `Status` when fetched/refreshed.

## Pinned versions (fill in after scaffold; keep in sync with package.json)
| Package | Pinned version |
|---|---|
| next | |
| next-auth (Auth.js) | |
| @aws-sdk/client-bedrock-runtime | |
| ws | |
| aws-cdk-lib | |
| typescript | |

## Saved documentation
| # | Topic | Source URL | Saved | Version/date-stamp | Local path | Status |
|---|---|---|---|---|---|---|
| 1 | Nova 2 Sonic — user guide: events, audio formats, turn-taking/VAD, languages, session limits | | | | aws/docs/nova-sonic/ | TODO |
| 2 | Nova Sonic official samples repo (TS/JS bidirectional example) | | | | aws/docs/nova-sonic/ | TODO |
| 3 | Bedrock Runtime SDK v3 — ConverseStreamCommand | | | | aws/docs/bedrock-runtime/ | TODO |
| 4 | Bedrock Runtime SDK v3 — InvokeModelWithBidirectionalStreamCommand | | | | aws/docs/bedrock-runtime/ | TODO |
| 5 | Bedrock model IDs / inference profiles — verify Sonnet 4.5 + Sonnet 5 access | | | | aws/docs/bedrock-runtime/ | TODO |
| 6 | ALB — WebSockets, idle timeout, stickiness, header-based listener rules | | | | aws/docs/alb/ | TODO |
| 7 | CloudFront — WebSocket support + cache/origin-request policies | | | | aws/docs/cloudfront/ | TODO |
| 8 | CloudFront — origin security: managed prefix list + custom origin header | | | | aws/docs/cloudfront/ | TODO |
| 9 | Cognito — user pool, OIDC app client, hosted UI, disable self-signup | | | | aws/docs/cognito/ | TODO |
| 10 | Auth.js v5 — Cognito provider, AUTH_* env naming, trustHost behind proxy | | | | aws/docs/auth/ | TODO |
| 11 | Next.js — custom server + production Docker build (pinned version) | | | | aws/docs/nextjs/ | TODO |
| 12 | ECS Fargate — task def, service, ALB integration | | | | aws/docs/ecs-fargate/ | TODO |
| 13 | CDK — L2 constructs used (ECS, ALB, CloudFront, Cognito, Pipeline) | | | | aws/docs/cdk/ | TODO |
| 14 | CodePipeline — CodeCommit availability check + CodeBuild + ECS deploy | | | | aws/docs/codepipeline/ | TODO |
```