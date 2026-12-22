# TokenPilot — LLM Cost Optimizer (by Meterline)

**TokenPilot** is a free, zero-login LLM cost audit web app built for engineering leads, CTOs, and founders spending $500–$50,000+/month on AI APIs. Users describe their LLM workloads in plain English, upload a usage CSV, or configure lines manually, and receive a deterministic, verifiable savings breakdown across model downgrades, intelligent routing, prompt caching, batch processing, and Meterline's 20% committed-use capacity—complete with a privacy-safe public `/report/[id]` share link.

- **Live Deployed URL:** `[Pending Vercel deployment — see Deploy section below]`
- **Demo Video Link:** `[Pending recording before final form submission]`

## Screenshots

> Captures generated from the local Next.js production build (update or add live URL captures after Vercel deployment).

- Landing & AI Intake: `[Pending screenshot capture]`
- Workload Calculator & Recharts Dashboard: `[Pending screenshot capture]`
- Public Shareable Report & OG Card (`/report/[id]`): `[Pending screenshot capture]`

---

## Core Features Implemented

1. **Multi-Workload Calculator (6 Providers, 18 Models)**: OpenAI, Anthropic, Google Gemini, Mistral AI, DeepSeek, and Together AI (open-weight Meta Llama), including flagship, mid-tier, and smallest models with `localStorage` draft persistence and OpenAI/Anthropic CSV import.
2. **Plain-English AI Intake (`/api/parse-workload`)**: Server-side LLM converts freeform text into structured workload lines, validates with Zod, highlights `AI-inferred` fields for user review before calculation, enforces a hard **$5/day UTC spend cap** and per-IP rate limiting, and falls back cleanly to the manual form on failure or missing keys.
3. **Deterministic Cost Calculation Engine (`src/lib/cost-engine/calculator.ts`)**: Sequential 5-stage waterfall (Model Downgrade → 35% Intelligent Routing → Prompt Caching → Batch API → Meterline 20% Committed Capacity) with zero double-counting.
4. **Analytics Results Dashboard**: Headline KPIs, Recharts lever & per-workload charts, top-3 model comparisons with honest trade-offs, and conditional CTAs (Meterline call CTA above $1,000/mo savings; honest "already lean" + price-drop alert signup below $50/mo).
5. **Lead Capture & Abuse Protection (`/api/leads`)**: Post-results email capture, Supabase persistence (with local JSON fallback in dev), Resend transactional report emails, and per-IP sliding-window rate limiting.
6. **Zero-PII Shareable Reports (`/report/[id]`)**: Unique public URLs that strip email, company name, and personal metadata, paired with dynamic `next/og` Open Graph PNG images (`/report/[id]/opengraph-image`).

---

## Quick Start

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env.local`:
```bash
cp .env.example .env.local
```

| Variable | Required? | Purpose |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_APP_URL` | Optional (defaults to `http://localhost:3000`) | Base URL for Open Graph links and Resend emails |
| `OPENAI_API_KEY` / `GEMINI_API_KEY` / `ANTHROPIC_API_KEY` | Optional (manual fallback when unset) | Server-side key for Plain-English AI Intake only |
| `LLM_DAILY_BUDGET_USD` | Optional (defaults to `5`) | Hard UTC daily spend cap on AI intake (capped at `$5`) |
| `SUPABASE_URL` & `SUPABASE_SERVICE_ROLE_KEY` | Optional (local `.data/store.json` fallback when unset) | PostgreSQL persistence (`supabase/migrations/001_initial_schema.sql`) |
| `RESEND_API_KEY` & `RESEND_FROM_EMAIL` | Optional | Transactional email delivery of saved report links |

### 3. Run Locally
```bash
npm run dev
```
Open `http://localhost:3000`.

### 4. Run Checks & Tests
```bash
npm run typecheck
npm run lint
npm test
npm run build
npx playwright test
```

### 5. Deploy to Vercel
1. Create a Supabase project and run [`supabase/migrations/001_initial_schema.sql`](supabase/migrations/001_initial_schema.sql) in the SQL Editor.
2. Push this repository to GitHub (`.github/workflows/ci.yml` runs lint, typecheck, unit tests, and build on `main`).
3. Import the repo in Vercel, add the environment variables from `.env.example`, set `NEXT_PUBLIC_APP_URL` to your `https://<app>.vercel.app` domain, and deploy.

---

## Decisions (5 Key Trade-Offs)

1. **Sequential Waterfall Over Independent Lever Sums**: Computing model downgrade, caching, and batching independently against baseline spend overstates savings by 20–40% (double-counting caching on a replaced model). Applying levers sequentially guarantees `sum(leverSavings) === baseline - optimized` identically, even though it makes individual lever bars slightly conservative.
2. **Effective Post-Batch/Cache Ranking in Downgrade Selection**: Ranking candidate downgrades strictly by list price caused DeepSeek V4 Pro ($0.66/$1.98, no Batch API) to beat Gemini 3.5 Flash ($0.50/$3.00, 50% Batch API) on 100% async jobs even though Gemini costs half as much after batching. Ranking eligible candidates by effective post-cache/post-batch cost fixes this while keeping every waterfall bar non-negative.
3. **Together AI Over Groq for Open-Weight Llama Pricing**: Groq's self-serve public console moved Meta Llama 3.1/3.3 models to "Contact Sales", so listing guessed Llama rates on Groq would violate pricing verifiability. Together AI publishes transparent serverless rates for Llama 3.3 70B, Llama 4 Maverick, and Llama 4 Scout, and we conservatively set its LLM batch discount to 0% per Together's docs.
4. **Offline System/CSS Font Stack Over `next/font/google`**: Remote font fetching during `next build` breaks in sandboxed or air-gapped CI environments. Using a clean CSS font stack keeps builds deterministic, fast, and immune to upstream font CDN outages.
5. **Local JSON Persistence Fallback Alongside Supabase**: Requiring live Supabase credentials just to test `/report/[id]` locally blocks evaluation. Providing a clean `.data/store.json` fallback behind `src/lib/storage/repository.ts` lets every feature (including public OG reports and the $5/day spend tracker) work immediately while switching seamlessly to Supabase RLS tables when credentials are set.

