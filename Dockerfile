# Multi-stage production Dockerfile (builds React PWA frontend + runs Fastify WebSocket backend on single port)
FROM node:22-slim AS web-builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY index.html tsconfig.json vite.config.ts ./
COPY public ./public
COPY src ./src
RUN npm run build

FROM node:22-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=4000
COPY server/package*.json ./server/
RUN cd server && npm ci
COPY server/tsconfig.json ./server/
COPY server/src ./server/src
COPY --from=web-builder /app/dist ./dist

EXPOSE 4000
CMD ["npm", "--prefix", "server", "run", "start"]
