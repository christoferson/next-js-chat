# Next.js — Custom Server (App Router)

- Source: https://nextjs.org/docs/app/guides/custom-server
- Saved: 2026-07-11
- Doc version stamp: Next.js 16.2.10, lastUpdated 2026-06-23
- Applies to pinned version: next@16.2.10

## Key facts

- `next start` is the default; a custom server is for programmatic control (we need it
  to attach a `ws` WebSocket server to the same HTTP server).
- **IMPORTANT — standalone output**: "When using standalone output mode, it does not
  trace custom server files. This mode outputs a separate minimal `server.js` file,
  instead. These cannot be used together." → Do NOT use `output: 'standalone'` with a
  custom server. The Docker image must ship `node_modules` + `.next` + our `server.js`
  and run `node server.js`.
- `server.js` is NOT run through the Next.js compiler/bundler. Its syntax must be
  compatible with the Node.js version in use (Node 22 here; ESM `import` is fine with
  `"type": "module"` in package.json).

## Canonical example (from docs, JS variant)

```js
import { createServer } from 'http'
import next from 'next'

const port = parseInt(process.env.PORT || '3000', 10)
const dev = process.env.NODE_ENV !== 'production'
const app = next({ dev })
const handle = app.getRequestHandler()

app.prepare().then(() => {
  createServer((req, res) => {
    handle(req, res)
  }).listen(port)

  console.log(
    `> Server listening at http://localhost:${port} as ${
      dev ? 'development' : process.env.NODE_ENV
    }`
  )
})
```

Official example repo variant (examples/custom-server/server.ts) additionally parses the
URL and passes it to the handler:

```ts
import { createServer } from 'http'
import { parse } from 'url'
import next from 'next'

const port = parseInt(process.env.PORT || '3000', 10)
const dev = process.env.NODE_ENV !== 'production'
const app = next({ dev })
const handle = app.getRequestHandler()

app.prepare().then(() => {
  createServer((req, res) => {
    const parsedUrl = parse(req.url!, true)
    handle(req, res, parsedUrl)
  }).listen(port)
})
```

## package.json scripts (from docs)

```json
{
  "scripts": {
    "dev": "node server.js",
    "build": "next build",
    "start": "NODE_ENV=production node server.js"
  }
}
```

## `next(options)` accepted options (from docs)

| Option       | Type               | Description |
| ------------ | ------------------ | ----------- |
| `conf`       | `Object`           | Same object as `next.config.js`. Defaults to `{}` |
| `dev`        | `Boolean`          | Launch in dev mode. Defaults to `false` |
| `dir`        | `String`           | Project location. Defaults to `'.'` |
| `quiet`      | `Boolean`          | Hide error messages containing server information. Defaults to `false` |
| `hostname`   | `String`           | Hostname the server is running behind |
| `port`       | `Number`           | Port the server is running behind |
| `httpServer` | `node:http#Server` | HTTP server Next.js is running behind |
| `turbopack`  | `Boolean`          | Enable Turbopack (enabled by default) |
| `webpack`    | `Boolean`          | Enable webpack |
