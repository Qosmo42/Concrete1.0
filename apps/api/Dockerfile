ARG NODE_IMAGE=node:22-bookworm-slim
ARG NPM_REGISTRY=https://registry.npmjs.org
FROM ${NODE_IMAGE}

RUN if ! command -v git >/dev/null 2>&1 || ! command -v curl >/dev/null 2>&1 || ! command -v unzip >/dev/null 2>&1; then \
      apt-get update && apt-get install -y --no-install-recommends ca-certificates curl git python3 tar unzip && rm -rf /var/lib/apt/lists/*; \
    fi

WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/faq-engine/package.json ./packages/faq-engine/package.json
COPY packages/shared/package.json ./packages/shared/package.json
COPY packages/ui-tokens/package.json ./packages/ui-tokens/package.json
COPY apps/api/package.json ./apps/api/package.json
COPY apps/cli/package.json ./apps/cli/package.json
COPY apps/console/package.json ./apps/console/package.json
COPY apps/widget/package.json ./apps/widget/package.json
COPY apps/faq-portal/package.json ./apps/faq-portal/package.json

RUN npm config set registry ${NPM_REGISTRY} && npm ci --no-audit --no-fund

COPY . .

RUN npm run build && cp apps/cli/dist/omnidesk.mjs skills/omnidesk-admin/cli/omnidesk.mjs

ENV NODE_ENV=production
ENV API_HOST=0.0.0.0
ENV API_PORT=3100

EXPOSE 3100

CMD ["sh", "-c", "if [ ! -f apps/api/dist/main.js ] || [ ! -f packages/faq-engine/dist/index.js ] || [ ! -f apps/widget/dist/chat-page.js ] || [ ! -f apps/console/dist/index.html ]; then npm run build && cp -f apps/cli/dist/omnidesk.mjs skills/omnidesk-admin/cli/omnidesk.mjs; fi && exec node apps/api/dist/main.js"]
