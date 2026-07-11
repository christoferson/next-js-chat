# CDK — construct facts used by /infra

- Sources (all fetched 2026-07-11, CDK API docs v2 site for aws-cdk-lib@2.261.0):
  - aws_ecs_patterns.ApplicationLoadBalancedFargateService
  - aws_cloudfront README + aws-cloudfront-origins README (GitHub main)
  - aws_cognito README
  - aws_ec2.Peer / PrefixList
  - aws_elasticloadbalancingv2.ApplicationListenerRule / ListenerAction
  - aws_codepipeline_actions README
  - aws_ecs.Secret
- Applies to pinned version: aws-cdk-lib@2.261.0

## ApplicationLoadBalancedFargateService (ecs_patterns)

- Props used: `cluster`, `cpu`, `memoryLimitMiB`, `desiredCount`, `publicLoadBalancer`
  (default true), `taskImageOptions` OR `taskDefinition` (mutually exclusive),
  `idleTimeout: Duration` (ALB idle timeout, 1–4000s; CFN default 60s),
  `healthCheckGracePeriod`, `minHealthyPercent`.
- Exposes `.loadBalancer`, `.targetGroup`, `.service`, `.taskDefinition`, `.listener`.
- Target group health check configured via `.targetGroup.configureHealthCheck({path, ...})`.

## CloudFront (Distribution + origins)

```ts
new cloudfront.Distribution(this, "Dist", {
  defaultBehavior: {
    origin: new origins.LoadBalancerV2Origin(lb, {
      protocolPolicy: cloudfront.OriginProtocolPolicy.HTTP_ONLY,
      readTimeout: Duration.seconds(60),      // >60 needs quota increase; hard cap 180
      keepaliveTimeout: Duration.seconds(60),
      customHeaders: { "X-Origin-Verify": secretValue },
    }),
    allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
    viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
    cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
    originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER,
  },
});
```
- ALB origin requires `internetFacing: true` (classic origin; VPC origins are the
  alternative — spec chose classic + lockdown).
- WebSockets: work through Distribution; ALL_VIEWER forwards Sec-WebSocket-* headers.
- customHeaders is supported for custom origins (ALB) — the mechanism for the
  origin-verify secret header.

## Security group lockdown to CloudFront prefix list

```ts
const pl = ec2.PrefixList.fromLookup(this, "CfOriginFacing", {
  prefixListName: "com.amazonaws.global.cloudfront.origin-facing",
});
sg.addIngressRule(ec2.Peer.prefixList(pl.prefixListId), ec2.Port.tcp(80));
```
- fromLookup is a context lookup → stack needs concrete env (account/region);
  cached in cdk.context.json.

## ALB listener rules (origin-verify header check)

```ts
new elbv2.ApplicationListenerRule(this, "Rule", {
  listener, priority: 10,
  conditions: [elbv2.ListenerCondition.httpHeader("X-Origin-Verify", [value])],
  action: elbv2.ListenerAction.forward([targetGroup]),
});
// default action: elbv2.ListenerAction.fixedResponse(403, {contentType, messageBody})
```
- Only one of action/targetGroups per rule; priorities unique, lowest wins.

## Cognito

- `new cognito.UserPool(..., { selfSignUpEnabled: false })` — "By default, self sign up
  is disabled... only administrators will be allowed to create users."
- `pool.addClient("app", { generateSecret: true, oAuth: { flows: {
  authorizationCodeGrant: true }, scopes: [OPENID, EMAIL, PROFILE], callbackUrls,
  logoutUrls } })`
- `client.userPoolClientSecret` → SecretValue for wiring into Secrets Manager.
- `pool.addDomain("D", { cognitoDomain: { domainPrefix } })` — hosted UI domain.

## ECS secrets injection

- `ecs.Secret.fromSecretsManager(secret, "jsonField"?)` — env var from Secrets Manager
  (optional JSON field).
- `ecs.Secret.fromSsmParameter(parameter)` — env var from SSM parameter.

## CodePipeline (CodeCommit → CodeBuild → ECS)

- `CodeCommitSourceAction({ actionName, repository, output })`
- `CodeBuildAction({ actionName, project, input, outputs })`
- `EcsDeployAction({ actionName, service, input })` — input artifact must contain
  `imagedefinitions.json` (array of `{name: <containerName>, imageUri}`); use
  `imageFile: artifact.atPath(...)` for other filenames. Default deploymentTimeout 60min.
- Docker builds in CodeBuild need `environment: { privileged: true }`.

## Chicken-and-egg notes (design decisions)

- CloudFront domain is unknown before first deploy, but Cognito callback URLs and
  AUTH_URL need it. Distribution is created in the same stack; `dist.distributionDomainName`
  is a lazy token usable in Cognito client callbackUrls and task env — no circularity
  because Cognito/task depend on Distribution, not vice versa.
- The ECS task's env AUTH_COGNITO_ISSUER needs pool id — same-stack token, fine.
- ORIGIN_VERIFY secret: generate once in Secrets Manager, read into both CloudFront
  customHeaders and the ALB listener rule (both same stack).
