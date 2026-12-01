# Imagen de producción con la salida standalone de Next.js. Basado en
# https://github.com/vercel/next.js/blob/canary/examples/with-docker/Dockerfile
#
# La compilación consulta la base para generar las páginas estáticas, así que
# necesita DATABASE_URL y PAYLOAD_SECRET. Se pasan como secreto de BuildKit y no
# quedan en ninguna capa de la imagen:
#   docker build --secret id=env,src=.env -t coleccion-inbal .
# Aplicar npm run migrate antes de construir; el build comprueba el historial.

FROM node:22.17.0-alpine AS base

FROM base AS deps
RUN apk add --no-cache libc6-compat
WORKDIR /app
COPY package.json package-lock.json ./
COPY scripts/parchear-payload-postgres.mjs ./scripts/parchear-payload-postgres.mjs
RUN npm ci

FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
ENV NEXT_OUTPUT=standalone
RUN --mount=type=secret,id=env,target=/app/.env npm run build

FROM base AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

COPY --from=builder /app/public ./public

RUN mkdir .next
RUN chown nextjs:nodejs .next

COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs

EXPOSE 3000
ENV PORT=3000

CMD ["sh", "-c", "HOSTNAME=0.0.0.0 node server.js"]
