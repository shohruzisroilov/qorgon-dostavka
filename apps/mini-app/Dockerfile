# Mini-app image: Vite build → nginx.
#
# Build konteksti — REPO ILDIZI:
#   podman build -f apps/mini-app/Dockerfile -t qorgon-miniapp .

# ─────────────────────────────────────────────────────────────────────
FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /app

FROM base AS deps
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY apps/mini-app/package.json apps/mini-app/
COPY packages/design/package.json packages/design/
COPY packages/shared/package.json packages/shared/
COPY packages/types/package.json packages/types/
COPY packages/database/package.json packages/database/
RUN pnpm install --frozen-lockfile

FROM deps AS build
COPY . .

# WebSocket manzili build vaqtida bundle ichiga yoziladi (Vite
# `import.meta.env` ni almashtiradi), shuning uchun u ARG bo'lishi
# kerak — runtime env o'zgaruvchisi kech qoladi.
ARG VITE_WS_URL
ARG VITE_API_URL
ENV VITE_WS_URL=$VITE_WS_URL
ENV VITE_API_URL=$VITE_API_URL

RUN pnpm --filter @qorgon/mini-app build

# ── Runtime ──────────────────────────────────────────────────────────
FROM nginx:1.27-alpine AS runtime

# SPA fallback SHU YERDA: usiz `/admin` yoki `/orders/123` ni
# to'g'ridan-to'g'ri ochish 404 beradi.
COPY infra/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/mini-app/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q --spider http://127.0.0.1/ || exit 1
