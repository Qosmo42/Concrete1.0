# 多阶段构建：前端静态产物 + Node 22 轻量后端一体化镜像
FROM node:22-alpine AS client-builder
WORKDIR /app/client
COPY client/package*.json ./
RUN npm ci
COPY client/ ./
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
COPY server/package*.json ./server/
RUN npm --prefix server ci --omit=dev
COPY server/src ./server/src
COPY --from=client-builder /app/client/dist ./client/dist
VOLUME ["/app/server/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "--no-warnings=ExperimentalWarning", "server/src/index.js"]
