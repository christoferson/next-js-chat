# Infra (AWS CDK)

Two stacks (us-east-1):

- **NextJsChatApp** — VPC (2 AZ, 1 NAT, Bedrock VPC endpoint), ECS Fargate + ALB,
  CloudFront, Cognito (self-signup disabled), ECR, Secrets Manager, IAM.
- **NextJsChatPipeline** — CodeCommit (existing repo, context `codecommitRepoName`) →
  CodeBuild (docker build/push via `buildspec.yml`) → ECS rolling deploy.

## Security model (verified in synthesized template)

- ALB has exactly one SG; ingress = CloudFront origin-facing managed prefix list only
  (resolved at deploy time by a custom resource — no synth-time EC2 permissions needed).
- Listener default action = 403 fixed response; a single rule forwards only when
  `X-Origin-Verify` matches the Secrets Manager value (CFN dynamic reference, not
  plaintext in the template). CloudFront injects the same header on every origin request.
- CloudFront: HTTPS viewer (redirect), HTTP-only to origin (no ALB cert in v1),
  CACHING_DISABLED + ALL_VIEWER (auth cookies, SSE, WebSocket upgrade headers pass).
- ALB idle timeout 300s (app pings WS every 30s).
- Task role: only the three Bedrock invoke actions on the exact model/profile ARNs.
- Cognito: `AllowAdminCreateUserOnly: true`, code-grant OAuth, callback URL points at
  the CloudFront domain.

## First deployment (order matters)

1. `cd infra && npm ci`
2. `npx cdk bootstrap aws://<account>/us-east-1` (once per account/region)
3. **Seed the ECR image** — the task definition references tag `bootstrap`, which must
   exist before the service can start:
   ```
   npx cdk deploy NextJsChatApp   # first attempt creates ECR + everything else;
                                  # ECS service will wait on the missing image
   # in parallel (or beforehand if the repo pre-exists):
   aws ecr get-login-password | docker login --username AWS --password-stdin <repoUri>
   docker build -t <repoUri>:bootstrap ..
   docker push <repoUri>:bootstrap
   ```
   (Alternatively create the repo + push before the first deploy; subsequent releases
   flow through the pipeline and update the tag via imagedefinitions.json.)
4. `npx cdk deploy NextJsChatPipeline`
5. Create users: `aws cognito-idp admin-create-user --user-pool-id <UserPoolId> --username <email> ...`
6. Open the `AppUrl` stack output.

## Notes

- Deploy credentials need broad rights (CFN, IAM, EC2, ECS, CloudFront, Cognito...).
  The local `admin` IAM user currently lacks even `ec2:Describe*` — deploy from a
  role with adequate permissions (or the pipeline account role).
- `cdk.context.json` is NOT committed (it caches the account-specific AZ list).
  If synth fails on `ec2:DescribeAvailabilityZones` with restricted credentials,
  create it locally:
  ```json
  {
    "availability-zones:account=<ACCOUNT_ID>:region=us-east-1": [
      "us-east-1a", "us-east-1b", "us-east-1c",
      "us-east-1d", "us-east-1e", "us-east-1f"
    ]
  }
  ```
- Cognito hosted-UI domain = context `cognitoDomainPrefix` + `-<accountId>`
  (appended at synth for global uniqueness without committing the account id).
