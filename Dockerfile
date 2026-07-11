# Multi-stage build for the custom-server Next.js app (runs `node server.js`).
# NOTE: `output: "standalone"` cannot be used with a custom server
# (aws/docs/nextjs/custom-server.md) — so the runtime image ships production
# node_modules + .next instead of the traced standalone bundle.

# ---- deps: full install for building ----
FROM public.ecr.aws/docker/library/node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# ---- builder: compile voice bridge + Next production build ----
FROM public.ecr.aws/docker/library/node:22-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# ---- prod-deps: prune to production dependencies only ----
FROM public.ecr.aws/docker/library/node:22-alpine AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# ---- runner ----
FROM public.ecr.aws/docker/library/node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000

RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs

COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/dist-server ./dist-server
COPY --from=builder /app/public ./public
COPY package.json next.config.mjs server.js ./

USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]
