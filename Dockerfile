# Marketor para Dokploy (o cualquier servidor con Docker).
# Datos: Postgres (DATABASE_URL) y la carpeta /data (volumen) con marcas, imágenes y fotos.

# ---------- Dependencias y build ----------
FROM node:22-bookworm-slim AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

# ---------- Ejecución ----------
FROM node:22-bookworm-slim AS runner
WORKDIR /app

# Chromium dibuja las láminas; las tipografías cubren textos, emojis y los diagramas.
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
     chromium fonts-liberation fonts-dejavu-core fonts-noto-core fonts-noto-color-emoji fonts-inter \
     tzdata ca-certificates \
  && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    MARKETOR_HOME=/data \
    MARKETOR_CHROME=/usr/bin/chromium \
    TZ=America/Tijuana

COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/.next ./.next
COPY --from=builder --chown=node:node /app/package.json /app/next.config.ts ./

RUN mkdir -p /data && chown node:node /data
VOLUME ["/data"]
USER node
EXPOSE 3000
CMD ["sh", "-c", "exec node_modules/.bin/next start -H 0.0.0.0 -p ${PORT:-3000}"]
