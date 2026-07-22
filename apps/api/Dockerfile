# API image.
#
# Build konteksti — REPO ILDIZI (pnpm workspace), `apps/api` emas:
#   podman build -f apps/api/Dockerfile -t qorgon-api .
#
# Sabab: `@qorgon/*` paketlari manba sifatida import qilinadi, ya'ni
# build paytida ular ham kerak.

# ─────────────────────────────────────────────────────────────────────
FROM node:22-alpine AS base
# Prisma alpine'da openssl'ni talab qiladi — usiz engine binary'ni
# aniqlay olmay, "failed to detect libssl" ogohlantirishi bilan noto'g'ri
# target tanlaydi va migrate/query engine ishlamaydi.
RUN apk add --no-cache openssl
RUN corepack enable
WORKDIR /app

# ── Bog'liqliklar ────────────────────────────────────────────────────
# Avval faqat manifestlar nusxalanadi: manba kodi o'zgarganda ham
# `pnpm install` qatlami keshdan olinadi va build sezilarli tezlashadi.
FROM base AS deps
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY packages/database/package.json packages/database/
COPY packages/shared/package.json packages/shared/
COPY packages/types/package.json packages/types/
COPY packages/design/package.json packages/design/
RUN pnpm install --frozen-lockfile

# ── Build ────────────────────────────────────────────────────────────
FROM deps AS build
COPY . .
# Prisma client build'dan OLDIN generatsiya qilinishi shart — `tsup`
# `@prisma/client` tiplarini talab qiladi.
RUN pnpm --filter @qorgon/database generate
RUN pnpm --filter @qorgon/api build

# ── Runtime ──────────────────────────────────────────────────────────
FROM base AS runtime
ENV NODE_ENV=production

# Faqat production bog'liqliklari. `--frozen-lockfile` lockfile bilan
# mos kelmasa build'ni to'xtatadi — bu "mening mashinamda ishlaydi"
# holatini oldini oladi.
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY packages/database/package.json packages/database/
COPY packages/shared/package.json packages/shared/
COPY packages/types/package.json packages/types/
COPY packages/design/package.json packages/design/
RUN pnpm install --frozen-lockfile --prod

# Prisma schema runtime'da ham kerak (`migrate deploy` va client generate uchun).
COPY --from=build /app/packages/database/prisma ./packages/database/prisma

# Client'ni SHU image ichida generatsiya qilamiz. Build bosqichidan
# `.prisma` papkasini nusxalash mo'rt edi — pnpm uni versiyaga bog'liq
# yo'lга (`.pnpm/@prisma+client@X.Y.Z/...`) joylaydi. Runtime'da qayta
# generatsiya qilish esa har doim to'g'ri joyга tushadi. `prisma` CLI
# endi `dependencies`da, shuning uchun `--prod` install bilan ham mavjud.
RUN pnpm --filter @qorgon/database generate

COPY --from=build /app/apps/api/dist ./apps/api/dist

# Yuklangan fayllar (do'kon rasmlari) uchun — `docker-compose.prod.yml`
# shu yo'lga doimiy volume ulaydi. Egasi OLDINDAN `node`ga o'tkaziladi:
# Docker named volume birinchi marta ulanganda shu papkaning egasini
# ("root" emas) meros oladi — aks holda quyidagi `USER node` bilan
# ishga tushgan process bu yerga yoza olmay, konteyner yiqilardi.
RUN mkdir -p /data/uploads/stores && chown -R node:node /data/uploads

# Root'dan ishlamaydi — konteyner buzilsa, hujumchining imkoniyati
# cheklangan bo'lsin.
USER node

EXPOSE 3000

# Konteyner orkestratori ilova haqiqatan javob berayotganini bilishi
# uchun. Busiz "ishlayapti" holati faqat process tirikligini bildiradi.
HEALTHCHECK --interval=30s --timeout=3s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

WORKDIR /app/apps/api
CMD ["node", "dist/server.js"]
