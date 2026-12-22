# The Jeridah Experience

A personalized, interactive static birthday celebration built with React 19, Vite 8, TypeScript, and Tailwind CSS v4.

## Key Features

- **Grand Entrance & Friendship Passport** with gentle optional Web Audio music (never autoplays; minimizing or hiding keeps playback untouched).
- **It All Started at a Party** (`Rewind – The Night We First Vibed`) and the final heartfelt personal letter.
- **Two Separate Personal Photo Galleries** (18 real bundled photographs in `/public/assets/aistudio/`): *Our Memories (Together)* and *The Birthday Girl (Solo)*, plus local upload/manage support via IndexedDB.
- **Interactive Games & Surprises**: *The Jeridah Compatibility Test* (Friendship Arcade), *Operation Jeridah* (5-stage Treasure Hunt), *Digital Photo Booth* (PNG collage export), *Fortune Cookie*, *Inside-Joke Suite* (Friendship Court, Unofficial Romance Department, Jeridah Awards, Breaking News), *Friendship Time Capsule*, *Appreciation Room*, *Laugh Factory*, *Secret Envelopes*, *Surprise Vault*, and an interactive *Birthday Cake*.
- **Special Interest Gifts**: *Her Dream Garage* (20 curated car photographs across 6 categories), *The Teddy Bear Wonderland* (14 curated teddy bear photographs across 5 categories), and *If You Could Have Both...* (synced gift pairing experience).
- **Personalize Studio**: edit text locally and export/import validated JSON backups (stored strictly in the visitor's browser).

## Local Development

**Requirements:** Node.js `22.x` (pinned in `.node-version` and `package.json` `engines`).

```bash
# Install dependencies (using the committed package-lock.json)
npm ci

# Start development server
npm run dev

# Type-check and build for production
npm run lint
npm run build
npm run preview
```

## Deploying to Vercel

This project is a **100% static frontend application**. No backend server, database, or private API keys are required.

| Setting | Value |
| --- | --- |
| **Framework Preset** | Vite |
| **Root Directory** | `./` |
| **Install Command** | `npm ci` (uses the committed `package-lock.json`) |
| **Build Command** | `npm run build` |
| **Output Directory** | `dist` |
| **Node.js Version** | `22.x` (pinned via `.node-version` and `package.json`) |
| **Environment Variables** | **None required** (do **not** add `GEMINI_API_KEY` or other secrets to Vercel) |

`vercel.json` is pre-configured with:
- SPA fallback rewrite to `/index.html` so direct URL access always works.
- Security headers including `Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, and `Strict-Transport-Security`.
- Safe weekly caching for unhashed static image directories under `/assets/aistudio/` and `/src/assets/images/`.

> **Note:** External car and teddy bear images load from `images.unsplash.com` and `images.pexels.com` (explicitly permitted in the CSP `img-src` directive). All personal photographs and editorial artwork are bundled directly inside this repository.
