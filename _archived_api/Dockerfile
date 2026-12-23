# Dockerfile untuk Express.js API server
FROM node:20-alpine

WORKDIR /app

# Copy dependency manifest dari folder api
COPY api/package.json api/package-lock.json* ./
RUN npm ci --omit=dev

# Copy source code API
COPY api/ ./

# Copy folder monitoring ke dalam app agar bisa akses node_modules
COPY monitoring/ ./monitoring/

# Expose port API
EXPOSE 3001

# Jalankan server
CMD ["node", "server.js"]
