# Auth.js v5 (NextAuth) — Cognito provider, env naming, proxy, WS-upgrade validation

- Sources (saved 2026-07-11):
  - https://authjs.dev/getting-started/installation
  - https://authjs.dev/getting-started/providers/cognito
  - https://authjs.dev/getting-started/deployment
  - https://authjs.dev/guides/extending-the-session
  - Installed package inspection: next-auth@5.0.0-beta.31 (dep: @auth/core@0.41.2)
- Applies to pinned version: next-auth@5.0.0-beta.31

## Setup (v5 API)

```ts
// auth.ts (project root)
import NextAuth from "next-auth"
import Cognito from "next-auth/providers/cognito"

export const { handlers, signIn, signOut, auth } = NextAuth({
  providers: [Cognito],
})
```

```ts
// app/api/auth/[...nextauth]/route.ts
import { handlers } from "@/auth"
export const { GET, POST } = handlers
```

- Next.js 16 renamed middleware.ts → **proxy.ts**: `export { auth as proxy } from "@/auth"`.
  Note: our custom server + `/api/health` exemption is handled with a matcher.

## Env vars (v5 naming — inferred automatically by provider id)

- `AUTH_SECRET` (required; ≥32 random chars; `openssl rand -base64 33`)
- `AUTH_COGNITO_ID`, `AUTH_COGNITO_SECRET`, `AUTH_COGNITO_ISSUER`
  - issuer = `https://cognito-idp.{region}.amazonaws.com/{PoolId}` (Pool ID, NOT app
    client id)
- `AUTH_TRUST_HOST=true` — REQUIRED behind CloudFront/ALB ("trust the X-Forwarded-Host
  header"); equivalent to `trustHost: true` in config.
- `AUTH_URL` — optional in v5 (host inferred from headers); only needed for non-default
  base path.
- Callback URL to register in Cognito: `https://<domain>/api/auth/callback/cognito`.

## Session strategy / cookies (from @auth/core source)

- Default session strategy without a DB adapter is **JWT**, encrypted (JWE
  A256CBC-HS512) with a key derived from AUTH_SECRET + salt, where **salt = cookie
  name**.
- Session cookie name: `authjs.session-token`, or `__Secure-authjs.session-token`
  when secure (HTTPS). (Verified in @auth/core/lib/utils/cookie.js.)

## Validating the WS upgrade request (server.js)

`next-auth/jwt` re-exports `getToken` from `@auth/core/jwt`:

```ts
import { getToken } from "next-auth/jwt"
const token = await getToken({
  req: { headers: { cookie: request.headers.cookie ?? "" } }, // Headers or plain record
  secret: process.env.AUTH_SECRET,
  secureCookie: boolean, // controls __Secure- prefix lookup
  // salt defaults to the cookie name implied by secureCookie
})
// token === null → invalid/absent session → reject upgrade with 403
```

(The jwt module carries a "may be refactored" warning — pinned version makes this safe;
re-verify on any next-auth upgrade.)

## jwt/session callbacks (role claim plumbing for future admin)

```ts
callbacks: {
  jwt({ token, profile }) {
    // Cognito groups arrive on the ID token profile as "cognito:groups"
    if (profile && profile["cognito:groups"]) token.role = ...
    return token
  },
  session({ session, token }) {
    // copy fields from token onto session
    return session
  },
}
```
