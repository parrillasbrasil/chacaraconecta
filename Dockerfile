# ============================================================================
# CHÁCARA CONECTA — DOCKERFILE DE PRODUÇÃO (COOLIFY / TRAEFIK / NODE 22)
# Desenvolvido por MODTRAX
#
# - Variáveis públicas VITE_* recebidas exclusivamente em tempo de build (ARG)
# - Credenciais privadas entram exclusivamente em runtime via Coolify
# - Totalmente independente de arquivos de preview ou Google AI Studio
# ============================================================================
FROM node:22-alpine AS builder

WORKDIR /app

# Variáveis públicas de compilação (Buildtime — injetadas automaticamente pelo Coolify)
ARG VITE_APP_ENV=production
ARG VITE_APP_VERSION=1.5.0
ARG VITE_APP_CYCLE=C25
ARG VITE_DEFAULT_TENANT_ID=chacara-das-nascentes
ARG VITE_ENABLE_DEMO_DATA=false
ARG VITE_FIREBASE_API_KEY
ARG VITE_FIREBASE_AUTH_DOMAIN
ARG VITE_FIREBASE_PROJECT_ID
ARG VITE_FIREBASE_STORAGE_BUCKET
ARG VITE_FIREBASE_MESSAGING_SENDER_ID
ARG VITE_FIREBASE_APP_ID
ARG VITE_FIREBASE_MEASUREMENT_ID
ARG VITE_FIREBASE_DATABASE_ID=(default)

ENV VITE_APP_ENV=${VITE_APP_ENV}
ENV VITE_APP_VERSION=${VITE_APP_VERSION}
ENV VITE_APP_CYCLE=${VITE_APP_CYCLE}
ENV VITE_DEFAULT_TENANT_ID=${VITE_DEFAULT_TENANT_ID}
ENV VITE_ENABLE_DEMO_DATA=${VITE_ENABLE_DEMO_DATA}
ENV VITE_FIREBASE_API_KEY=${VITE_FIREBASE_API_KEY}
ENV VITE_FIREBASE_AUTH_DOMAIN=${VITE_FIREBASE_AUTH_DOMAIN}
ENV VITE_FIREBASE_PROJECT_ID=${VITE_FIREBASE_PROJECT_ID}
ENV VITE_FIREBASE_STORAGE_BUCKET=${VITE_FIREBASE_STORAGE_BUCKET}
ENV VITE_FIREBASE_MESSAGING_SENDER_ID=${VITE_FIREBASE_MESSAGING_SENDER_ID}
ENV VITE_FIREBASE_APP_ID=${VITE_FIREBASE_APP_ID}
ENV VITE_FIREBASE_MEASUREMENT_ID=${VITE_FIREBASE_MEASUREMENT_ID}
ENV VITE_FIREBASE_DATABASE_ID=${VITE_FIREBASE_DATABASE_ID}

COPY package*.json ./
RUN if [ -f package-lock.json ]; then npm ci --no-audit --no-fund; else npm install --no-audit --no-fund; fi

COPY . .
RUN npm run build

# ============================================================================
# STAGE 2: RUNTIME SEGURO (USUÁRIO NÃO-ROOT, PORTA INTERNA 3000, ZERO SEGREDOS)
# ============================================================================
FROM node:22-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

COPY --from=builder --chown=node:node /app/package*.json ./
COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/dist ./dist
COPY --from=builder --chown=node:node /app/public ./public
COPY --from=builder --chown=node:node /app/server.ts ./server.ts
COPY --from=builder --chown=node:node /app/server ./server
COPY --from=builder --chown=node:node /app/shared ./shared

# Volume persistente para cardápios em PDF e dados do backend (montar no Coolify)
RUN mkdir -p /app/data/uploads && chown -R node:node /app/data
ENV UPLOADS_DIR=/app/data/uploads
VOLUME ["/app/data"]

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://127.0.0.1:3000/api/ready || exit 1

CMD ["npx", "tsx", "server.ts"]
