# CloudFront + ALB request limits (fetched 2026-12-13)

Sources:
- CloudFront quotas: https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/cloudfront-limits.html
- ALB quotas: https://docs.aws.amazon.com/elasticloadbalancing/latest/application/load-balancer-limits.html

## CloudFront
- **Maximum size of an HTTP request body: 64 GB.**
- Max request / origin response length incl. headers + query string, excluding body: 32,768 bytes.
- Max URL length: 8,192 bytes.
- Response timeout per origin (origin read timeout): 1–120 s (adjustable via quota request).
  Ours: `readTimeout: 60s` in infra/lib/app-stack.ts. For streamed responses CloudFront
  needs bytes from the origin within this window, so `/api/chat` sends an SSE keepalive
  comment every 15 s while a model thinks silently (high effort + images can exceed 60 s).
- Keep-alive timeout per origin: 1–300 s. WebSocket idle timeout: 10 minutes.
- Lambda@Edge (40 KB viewer / 1 MB origin body exposure), CloudFront Functions (no body
  access) and field-level encryption (1 MB) have small body limits; AWS WAF inspects only
  the first 16–64 KB unless a size rule blocks larger bodies. **None of these are attached
  in infra/lib (checked 2026-12-13)** — if WAF is added later, don't add a body-size rule
  that blocks image uploads to /api/chat.

## ALB
- No request body size quota. HTTP header limits: request line 16 K, single header 16 K,
  entire request header 64 K, entire response header 32 K.

## Conclusion for image sessions
Our largest request (5 images x 5 MB base64 ≈ 25 MB, proxyClientMaxBodySize 32mb) is far
below CloudFront's 64 GB body quota; ALB imposes none.
