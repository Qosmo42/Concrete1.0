# syntax=docker/dockerfile:1
# Multi-target image for the OpenMail stack: api, bot, dashboard.
FROM node:22-alpine AS base
RUN apk add --no-cache openssl libc6-compat && corepack enable
WORKDIR /app
LABEL org.opencontainers.image.title="OpenModmail" \
      org.opencontainers.image.authors="Rathio12" \
      org.opencontainers.image.source="https://github.com/Rathio12/OpenModmail" \
      org.opencontainers.image.url="https://github.com/Rathio12/OpenModmail" \
      org.opencontainers.image.licenses="SEE LICENSE IN LICENSE" \
      org.opencontainers.image.description="Self-hostable Discord modmail and support platform"

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/bot/package.json apps/bot/
COPY apps/dashboard/package.json apps/dashboard/
COPY packages/config/package.json packages/config/
COPY packages/core/package.json packages/core/
COPY packages/database/package.json packages/database/
COPY packages/integrations/package.json packages/integrations/
COPY packages/permissions/package.json packages/permissions/
COPY packages/shared/package.json packages/shared/
COPY packages/ui/package.json packages/ui/
RUN pnpm install --frozen-lockfile

FROM deps AS source
COPY . .
RUN pnpm --filter @openmodmail/database exec prisma generate

FROM source AS api
ENV NODE_ENV=production
RUN mkdir -p /app/uploads && chown -R node:node /app/uploads
USER node
EXPOSE 3000
CMD ["node_modules/.bin/tsx", "apps/api/src/index.ts"]

FROM source AS bot
ENV NODE_ENV=production
USER node
CMD ["node_modules/.bin/tsx", "apps/bot/src/index.ts"]

FROM source AS dashboard-build
RUN pnpm --filter @openmodmail/dashboard build

FROM nginx:1.27-alpine AS dashboard
LABEL org.opencontainers.image.title="OpenModmail" \
      org.opencontainers.image.authors="Rathio12" \
      org.opencontainers.image.source="https://github.com/Rathio12/OpenModmail" \
      org.opencontainers.image.url="https://github.com/Rathio12/OpenModmail" \
      org.opencontainers.image.licenses="SEE LICENSE IN LICENSE" \
      org.opencontainers.image.description="Self-hostable Discord modmail and support platform"
COPY infrastructure/docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=dashboard-build /app/apps/dashboard/dist /usr/share/nginx/html
EXPOSE 80
