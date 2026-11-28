# Edu CRM — production obrazi (Next.js 16 + Prisma). Qo‘llanma: deploy/README.md
FROM node:22-alpine AS deps
WORKDIR /app
RUN apk add --no-cache openssl libc6-compat
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci

FROM node:22-alpine AS build
WORKDIR /app
RUN apk add --no-cache openssl libc6-compat
ENV NEXT_TELEMETRY_DISABLED=1
# NEXT_PUBLIC_* qiymatlar build vaqtida kodga yoziladi
ARG NEXT_PUBLIC_APP_NAME="Edu CRM"
ARG NEXT_PUBLIC_APP_URL
ARG NEXT_PUBLIC_LIVEKIT_URL
ENV NEXT_PUBLIC_APP_NAME=$NEXT_PUBLIC_APP_NAME NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL NEXT_PUBLIC_LIVEKIT_URL=$NEXT_PUBLIC_LIVEKIT_URL
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate && npm run build

FROM node:22-alpine AS run
WORKDIR /app
# pg_dump — kunlik zaxira nusxa uchun; tzdata — Toshkent vaqti
RUN apk add --no-cache openssl libc6-compat postgresql16-client tzdata
ENV NODE_ENV=production TZ=Asia/Tashkent NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app ./
RUN mkdir -p /app/uploads /app/backups && chown -R node:node /app/uploads /app/backups
USER node
EXPOSE 3000
HEALTHCHECK --interval=60s --timeout=10s --start-period=90s --retries=3 CMD wget -qO- http://127.0.0.1:3000/api/v1/health >/dev/null || exit 1
CMD ["npm", "run", "start"]
