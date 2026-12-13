# Vitest 5.1.2 (fetched 2026-12-13)

Source: https://vitest.dev/config/ (version from `npm view vitest version`, pinned exact in
package.json devDependencies).

- Config file: Vitest looks for `vitest.config.{ts,mts,cts,js,mjs,cjs}` first, then
  `vite.config.*`; a vitest.config takes priority (vite.config options are ignored).
- Without Vite: `import { defineConfig } from 'vitest/config'`, test options under `test`.
- Vite options such as `resolve.alias` go at the **top level**, not inside `test`.
- `configDefaults` / `mergeConfig` are exported from `vitest/config`.
- `VITEST_SKIP_INSTALL_CHECKS=1` disables dependency install prompts.

## Our usage
- `vitest.config.mts`: alias `@` → project root (mirrors tsconfig `paths`), Node environment.
- `npm test` → tests/unit (no network). `npm run test:integration` → tests/integration
  (calls a running dev server + Bedrock; costs tokens; needs AWS credentials).
