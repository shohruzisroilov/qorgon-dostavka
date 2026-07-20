# Admin sayti image: Vite build → nginx.
#
# Build konteksti — REPO ILDIZI:
#   podman build -f apps/admin/Dockerfile -t qorgon-admin .

# ─────────────────────────────────────────────────────────────────────
FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /app

FROM base AS deps
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY apps/admin/package.json apps/admin/
COPY packages/design/package.json packages/design/
COPY packages/shared/package.json packages/shared/
COPY packages/types/package.json packages/types/
RUN pnpm install --frozen-lockfile --filter @qorgon/admin...

FROM deps AS build
COPY . .

# Manzillar build vaqtida bundle ichiga yoziladi (Vite
# `import.meta.env` ni almashtiradi), shuning uchun ular ARG —
# runtime env o'zgaruvchisi kech qoladi.
ARG VITE_API_URL
ARG VITE_WS_URL
ENV VITE_API_URL=$VITE_API_URL
ENV VITE_WS_URL=$VITE_WS_URL

RUN pnpm --filter @qorgon/admin build

# ── Runtime ──────────────────────────────────────────────────────────
FROM nginx:1.27-alpine AS runtime

# Mini-app'nikidan BOSHQA konfiguratsiya: admin sayti indekslanmasligi
# va qo'shimcha xavfsizlik sarlavhalari bilan beriladi.
COPY infra/nginx-admin.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/admin/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q --spider http://127.0.0.1/ || exit 1
