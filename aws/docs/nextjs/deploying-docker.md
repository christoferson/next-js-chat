# Next.js — Deploying (Node.js server / Docker)

- Source: https://nextjs.org/docs/app/getting-started/deploying
- Saved: 2026-07-11
- Doc version stamp: Next.js 16.2.10, lastUpdated 2026-06-23
- Applies to pinned version: next@16.2.10

## Key facts

- Node.js server and Docker deployments support **all** Next.js features.
- Official Docker template uses `output: "standalone"` — **NOT applicable to us**,
  because standalone output cannot be combined with a custom server
  (see custom-server.md). Our Dockerfile must instead:
  1. `next build` (default output)
  2. ship `.next/`, `public/`, `node_modules` (production deps), `server.js`
  3. run `NODE_ENV=production node server.js`
- Best-practice containerization references: Docker's official Next.js guide
  (https://docs.docker.com/guides/nextjs) and the with-docker example
  (https://github.com/vercel/next.js/tree/canary/examples/with-docker) — adapt for
  custom server (no standalone).
