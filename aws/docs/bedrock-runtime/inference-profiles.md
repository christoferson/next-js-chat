# Bedrock — Cross-Region Inference Profiles (`global.` prefix)

- Source: https://docs.aws.amazon.com/bedrock/latest/userguide/cross-region-inference.html
  (saved 2026-07-11)

## Key facts

- Two kinds of cross-Region inference profiles:
  - **Geographic** (`us.`, `eu.`, `apac.` prefixes): routing stays within the geography.
  - **Global** (`global.` prefix): Bedrock routes to the optimal commercial Region
    worldwide; highest throughput and ~10% cheaper than geographic profiles.
- Use the inference profile ID directly as `modelId` in Converse/ConverseStream/
  InvokeModel calls. Our text models are global profiles:
  - `global.anthropic.claude-sonnet-5`
  - `global.anthropic.claude-sonnet-4-5-20250929-v1:0`
- Pricing is based on the **source Region** (the Region you call from — us-east-1).
- Requests can be routed to Regions not manually enabled in the account; no manual
  Region enablement needed. Data stays on the AWS network, encrypted in transit.
- SCP consideration for global profiles: policies must allow
  `"aws:RequestedRegion": "unspecified"`.
- CloudTrail logs land in the source Region; `additionalEventData.inferenceRegion`
  identifies where the request was processed.
- **IAM (for CDK step)**: allow both the inference-profile ARN in the calling account
  AND the underlying foundation-model ARNs (which for global profiles span regions —
  use `arn:aws:bedrock:*::foundation-model/anthropic.claude-...` wildcarded on region).
- Inference profiles do not support Provisioned Throughput.
