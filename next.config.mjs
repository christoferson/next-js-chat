// Plain .mjs (not .ts): the production image ships only prod dependencies, and
// loading next.config.ts at runtime would require the typescript package.
// NOTE: no `output: "standalone"` — standalone output does not trace custom server
// files and cannot be combined with our server.js (aws/docs/nextjs/custom-server.md).
/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    // proxy.ts buffers request bodies and silently truncates above 10MB by default.
    // Image sessions resend up to 5 images (25MB base64) per turn
    // (aws/docs/nextjs/proxy-body-size.md, lib/images.ts).
    proxyClientMaxBodySize: "32mb",
  },
};

export default nextConfig;
