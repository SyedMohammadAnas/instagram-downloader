FROM node:22-alpine AS base

FROM base AS deps
RUN apk add --no-cache libc6-compat
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci --no-audit --no-fund

FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    INSTANOTES_YTDLP_BIN=/opt/yt-dlp/bin/yt-dlp

# yt-dlp lives in its own venv owned by the runtime user so it can update itself on start
# (Instagram changes often; stale yt-dlp is the most common reason downloads break).
RUN apk add --no-cache python3 py3-pip ffmpeg tini \
    && python3 -m venv /opt/yt-dlp \
    && /opt/yt-dlp/bin/pip install --no-cache-dir -U yt-dlp \
    && chown -R node:node /opt/yt-dlp

COPY --from=builder --chown=node:node /app/public ./public
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --chown=node:node docker-entrypoint.sh /usr/local/bin/instanotes-entrypoint
RUN chmod +x /usr/local/bin/instanotes-entrypoint

# The "node" user is uid 1000, which matches the vault owner on the homelab.
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=10s --start-period=30s \
  CMD wget -qO- http://127.0.0.1:3000/api/instanotes/health >/dev/null || exit 1
ENTRYPOINT ["/sbin/tini", "--", "instanotes-entrypoint"]
CMD ["node", "server.js"]
