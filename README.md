# Talk2Stranger — Production Voice Call & Text Chat Web App

Full-stack, real-time international stranger voice call & ephemeral text chat web application (PWA-installable on PC, Android, and iOS).

## Architecture Overview

- **Frontend (`src/`)**: React 19 + TypeScript + Vite + Vanilla CSS (Warm Sunset Light & Night Lake Dark themes, PC 3-column split-screen & Mobile phone-app layout, real Service Worker PWA install, hidden SEO JSON-LD/Open Graph/Sitemap).
- **WebRTC Voice Engine (`src/services/webrtc.ts`)**: Opus FEC/DTX 32kbps adaptive SDP tuning, Trickle ICE, automatic ICE Restart (Wi-Fi ↔ 4G recovery), Hide-IP TURN relay policy, live Web Audio metering, and smooth continuous canvas waveform (`SmoothVoiceWave.tsx`).
- **Real-Time Backend (`server/`)**: Fastify 5 + Helmet + CORS + Native WebSockets (`ws`) + strict Zod validation + Bucketed Multi-Tier Priority Matching Engine (`Jaccard` interest scoring, Trust proximity, Wait-time boost, Progressive Relaxation, Anti-Rematch Ring Buffer, Shadow Queue troll isolation, Redis Atomic Lua Script ready).
- **Security & Safety (`server/src/security/`)**: Salted HMAC-SHA256 IP hashing, AES-256-GCM encrypted short-TTL report evidence, ephemeral HMAC-SHA1 TURN credentials, sliding-window rate limiter, real-time phishing/profanity filter, and 3-reporter auto-ban pipeline.

## Local Development

```bash
# 1. Start the real-time backend server (port 4000)
cd server && npm install && npm run dev

# 2. Start the frontend dev server (port 5173, proxies /api and /ws to port 4000)
cd .. && npm install && npm run dev
```

## Testing & Verification

```bash
# Backend unit + 2-user live WebSocket integration tests
cd server && npm run typecheck && npm test

# Frontend TypeScript check + production build
cd .. && npm run build
```

## Zero-Cost Production Deployment Environment Variables

Set these on your signaling server host (Oracle Always-Free ARM VM / Fly.io / Render):

```env
PORT=4000
CORS_ORIGIN=https://yourdomain.com
HASH_SALT=<random-64-char-hex>
EVIDENCE_KEY=<random-64-char-hex>
# Optional multi-node scaling & TURN relay (Cloudflare Calls 1 TB/month free):
REDIS_URL=rediss://...
TURN_URLS=turn:turn.cloudflare.com:3478?transport=udp,turns:turn.cloudflare.com:5349?transport=tcp
TURN_SECRET=<cloudflare-turn-hmac-secret>
```

## 1-Click Free Live Deployment

- **Deploy Free Live HTTPS + WebSocket App on Render:**
  [Deploy to Render](https://render.com/deploy?repo=https://github.com/mosino94/talk2stranger)
  Uses the included `render.yaml` and multi-stage `Dockerfile` to build the React PWA and run the Fastify + WebSocket signaling server together on one free HTTPS/WSS URL.
