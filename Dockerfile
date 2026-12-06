# Edu CRM — production obrazi (Next.js 16 + Prisma). Qo‘llanma: deploy/README.md
# Yakuniy obrazda faqat ishlash uchun keraklilar: Next "standalone" build (kuzatilgan fayllar), public, prisma
# va baza buyruqlari uchun alohida asboblar (prisma CLI, tsx). Dev paketlar, build keshi va manba kod kirmaydi.
FROM node:22-alpine AS deps
WORKDIR /app
RUN apk add --no-cache openssl libc6-compat
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
RUN npm ci

FROM node:22-alpine AS build
WORKDIR /app
RUN apk add --no-cache openssl libc6-compat
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_OUTPUT_STANDALONE=1
# NEXT_PUBLIC_* qiymatlar build vaqtida kodga yoziladi
ARG NEXT_PUBLIC_APP_NAME="Edu CRM"
ARG NEXT_PUBLIC_APP_URL
ARG NEXT_PUBLIC_LIVEKIT_URL
ENV NEXT_PUBLIC_APP_NAME=$NEXT_PUBLIC_APP_NAME NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL NEXT_PUBLIC_LIVEKIT_URL=$NEXT_PUBLIC_LIVEKIT_URL
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate && npm run build

# Baza buyruqlari uchun asboblar: `prisma db push`, `npm run db:seed` (versiyalar package-lock bilan bir xil)
FROM node:22-alpine AS tools
WORKDIR /opt/tools
RUN apk add --no-cache openssl libc6-compat \
  && npm init -y >/dev/null \
  && npm install --omit=dev --no-audit --no-fund prisma@6.19.3 tsx@4.23.13 bcryptjs@3.0.3 \
  && npm cache clean --force

FROM node:22-alpine AS run
WORKDIR /app
# pg_dump — kunlik zaxira nusxa uchun; tzdata — Toshkent vaqti
RUN apk add --no-cache openssl libc6-compat postgresql16-client tzdata
ENV NODE_ENV=production TZ=Asia/Tashkent NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0 \
  PATH=/opt/tools/node_modules/.bin:$PATH NODE_PATH=/opt/tools/node_modules
COPY --from=tools /opt/tools /opt/tools
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/scripts ./scripts
# Ilova fayllari faqat o‘qish uchun; yozish — yuklangan fayllar, zaxira va Next keshi
RUN mkdir -p /app/uploads /app/backups /app/.next/cache && chown -R node:node /app/uploads /app/backups /app/.next/cache
USER node
EXPOSE 3000
HEALTHCHECK --interval=60s --timeout=10s --start-period=90s --retries=3 CMD wget -qO- http://127.0.0.1:3000/api/v1/health >/dev/null || exit 1
CMD ["node", "server.js"]
