FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY . .
RUN mkdir -p uploads && chown node:node uploads
USER node
RUN JWT_SECRET=build-check node -e "require('./server')"
CMD ["node", "server.js"]
