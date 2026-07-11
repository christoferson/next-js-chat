# CloudFront — origin security (managed prefix list + custom origin header)

- Source: https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/LocationsOfEdgeServers.html
  (saved 2026-07-11)

## Managed prefix list

- `com.amazonaws.global.cloudfront.origin-facing` (IPv4) — "contains the IP address
  ranges of all of CloudFront's globally distributed origin-facing servers"; AWS keeps
  it current. IPv6 variant: `com.amazonaws.global.ipv6.cloudfront.origin-facing`.
- Use in a VPC security group ingress rule to allow only CloudFront to reach the
  origin; remove all other inbound rules.
- The `pl-` ID differs per region → resolve at deploy time (we use an AwsCustomResource
  calling ec2:DescribeManagedPrefixLists; PrefixList.fromLookup would need synth-time
  EC2 permissions we don't have locally).
- Quota note: this prefix list has a special (large) weight against VPC security-group
  rule quotas.

## Custom origin header (defense in depth)

Prefix list alone allows ANY CloudFront distribution (including other accounts') to
reach the ALB. The `X-Origin-Verify: <secret>` custom origin header, checked by an ALB
listener rule (default action 403), restricts to OUR distribution. Secret lives in
Secrets Manager; the template embeds only a `{{resolve:secretsmanager:...}}` dynamic
reference. Rotation = rotate secret, redeploy stack (updates both CF and ALB rule).
