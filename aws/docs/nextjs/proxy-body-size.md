# Next.js 16 — proxyClientMaxBodySize (experimental)

Source: installed docs `node_modules/next/dist/docs/01-app/03-api-reference/05-config/
01-next-config-js/proxyClientMaxBodySize.md` (next 16.2.10, read 2026-12-13); default
also visible in `node_modules/next/dist/server/config-shared.js` (`proxyClientMaxBodySize: 10485760`).

- When `proxy.ts` is used, Next.js clones and buffers the request body in memory so both
  proxy and the route handler can read it.
- **Default limit 10MB.** Above it, only the first N bytes are buffered, a warning is logged,
  and the request continues with a **partial body — no error to the client**.
- Configure in next.config: `experimental: { proxyClientMaxBodySize: '30mb' }`
  (string units b/kb/mb/gb, or a number of bytes). Applies per request.

## Our usage
`/api/chat` passes through proxy.ts (auth gate). Image sessions resend every image with
each turn: up to 5 images × 5 MB base64 (Claude's Bedrock per-image cap) ≈ 25 MB JSON.
We set the limit to 32mb; per-image (3.75 MB raw) x 5-image caps on client and server keep
requests under it. Downstream, CloudFront allows 64 GB bodies and ALB has no body quota
(aws/docs/cloudfront/request-limits.md). Verified locally: a 16 MB request passed intact.
