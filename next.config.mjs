// Plain .mjs (not .ts): the production image ships only prod dependencies, and
// loading next.config.ts at runtime would require the typescript package.
// NOTE: no `output: "standalone"` — standalone output does not trace custom server
// files and cannot be combined with our server.js (aws/docs/nextjs/custom-server.md).
/** @type {import('next').NextConfig} */
const nextConfig = {};

export default nextConfig;
