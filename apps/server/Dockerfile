# syntax=docker/dockerfile:1.7
FROM node:20-bookworm-slim

ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true \
    PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium

ARG INSTALL_CHROMIUM=1
RUN if [ "$INSTALL_CHROMIUM" = "1" ]; then \
      apt-get update \
      && apt-get install -y --no-install-recommends chromium ca-certificates fonts-liberation openssl \
      && rm -rf /var/lib/apt/lists/*; \
    else \
      apt-get update \
      && apt-get install -y --no-install-recommends ca-certificates openssl \
      && rm -rf /var/lib/apt/lists/*; \
    fi

WORKDIR /app
COPY . .
RUN --mount=type=cache,target=/root/.npm \
    npm ci --include=dev --no-audit --no-fund --fetch-retries=5 --fetch-timeout=300000 \
    && npm run build --workspace=apps/server \
    && mkdir -p /data/db /data/sessions \
    && chown -R node:node /app /data

ENV NODE_ENV=production
EXPOSE 3000
USER node

CMD ["sh", "-c", "mkdir -p /data/db /data/sessions && ./node_modules/.bin/prisma migrate deploy --schema apps/server/prisma/schema.prisma && node apps/server/dist/prisma/seed.js && exec node apps/server/dist/src/index.js"]
