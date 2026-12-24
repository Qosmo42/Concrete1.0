FROM node:24-alpine

WORKDIR /app

# Instal dependensi produksi saja
COPY package*.json ./
RUN npm install --omit=dev --no-audit --no-fund && npm cache clean --force

# Salin source code yang dibutuhkan
COPY config.js index.js register-commands.js ./
COPY src/ ./src/

# Jalankan sebagai non-root user bawaan image node
USER node

CMD ["node", "index.js"]
