# Pulse36 — Just better search

Pulse36 (**"Just better search"**) is a dark-theme 3D, zero-sign-in Indian job discovery portal surfacing verified openings posted within the last **36 hours** across major Indian cities and Remote (India).

## Key Features
- **Strict 36-Hour Original Post Expiry**: Every job stays on the platform for at most **36 hours from its original post timestamp**, after which it vanishes automatically on both server and client.
- **Fully Automatic 4-Hour Crawler**: Every active engine (ATS portals, Indian & global job boards, Custom Engine feeds, and configured API keys) runs automatically every 4 hours on the server (`60s` expiry purge sweep + `5m` automatic UI sync).
- **808 Curated Companies Registry**: Covers settled **Product-Based** (`314`), **Service-Based** (`226`), and **Startup** (`268`) companies, including **182** live public ATS feeds (`Greenhouse`, `Lever`, `Ashby`, `SmartRecruiters`, `Workable`).
- **4-Hour Multi-Source Crawler**: Automatically polls verified ATS career pages, **LinkedIn India**, **Shine.com**, **Y Combinator**, **RemoteOK**, **WeWorkRemotely**, **Remotive**, **Himalayas**, **Jobicy**, and **Arbeitnow** every 4 hours (240 minutes).
- **Pulse36 Automatic RSS/JSON & Bridge Engine**:
  - Automatically polls built-in open **JSON / RSS** feeds (`WorkingNomads`, `RealWorkFromAnywhere`) alongside **Direct ATS**, **LinkedIn India**, **Shine.com**, **Y Combinator**, and global remote feeds—zero manual configuration needed.
  - Programmatic REST endpoints (`POST /api/engines/feeds`, `POST /api/engines/import`) and optional server environment variables (`SERPAPI_KEY`, `RAPIDAPI_KEY`, `JOOBLE_API_KEY`, `CAREERJET_AFFID`, `ADZUNA_APP_ID`, `ADZUNA_APP_KEY`) integrate automatically on the 4-hour server sweep.
- **Citywise Filtering & Resume Matching**: Local-first city filtering across Pune, Delhi NCR, Hyderabad, Bengaluru, Mumbai, Lucknow, Chennai, Kolkata, Ahmedabad, and Remote (India), plus client-side resume parsing (`PDF`, `DOCX`, `TXT`) with zero sign-in required.
- **Direct Apply Links & Structured JD Drawer**: Rejects generic career homepages and search-result links in favor of direct job post URLs, paired with parsed Overview / Responsibilities / Requirements summaries, Save bookmarks, and Share modals.

## Quick Start

```bash
npm install
npm run typecheck
npm run build
npm start
```

For local hot-reload development (API on `:3001` + Vite frontend):

```bash
npm run dev
```

Copy `.env.example` to `.env` if you want to configure optional backup partner API keys (`SERPAPI_KEY`, `RAPIDAPI_KEY`, `JOOBLE_API_KEY`, `CAREERJET_AFFID`, `ADZUNA_APP_ID`, `ADZUNA_APP_KEY`). Never commit `.env` to version control.

## Open-Source REST API (`MIT` License)
Pulse36 exposes its own MIT-licensed public REST API at `/api/v1`:
- `GET /api/v1/health` — live API status, engine totals, backup configuration flags
- `GET /api/v1/jobs?city=Pune&platform=all&q=react&sort=oldest&limit=100` — query fresh `<36h` jobs
- `GET /api/v1/jobs/platform/:platform` — direct JSON feed by platform (`linkedin`, `naukri`, `glassdoor`, `indeed`, `shine`, `direct-ats`, `y-combinator`, `arbeitnow`, `jobicy`, `remotive`, `remoteok`, `himalayas`)
- `GET /api/v1/engines` — per-platform live counts and crawler telemetry
- `GET /api/v1/companies` — 808 curated Product, Service & Startup companies
- `GET /api/v1/cities` — supported Indian metro & remote hubs
- `GET /api/v1/openapi.json` — OpenAPI 3.1.0 specification

## Production Deployment Modes
- **Vercel (Full Serverless Backend + CDN):** Included `vercel.json` and `api/index.ts` automatically route `/api/*` to Express serverless functions (`LinkedIn India`, `Shine.com`, `227` ATS boards, Resume PDF/DOCX parsing, Custom Feeds).
- **Render / Railway / Fly / VPS (Full Node Autopilot):** Build with `npm run build` and start with `npm start` (`prestart` builds automatically).
- **GitHub Pages / Netlify Static / Cloudflare Pages:** When deployed as static `dist/` without a Node backend, Pulse36 automatically detects static hosting and switches to **Browser Autopilot** (`Greenhouse`, `Lever`, `Ashby`, `SmartRecruiters`, `Y Combinator`, `RemoteOK`, `Remotive`, `Jobicy`, `Arbeitnow`).
