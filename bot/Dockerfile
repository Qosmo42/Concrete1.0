# Dockerfile untuk WhatsApp + Telegram bot
FROM node:20-alpine

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm ci --omit=dev

COPY . .

EXPOSE 3002

# index.js menjalankan kedua bot sekaligus
CMD ["node", "index.js"]
