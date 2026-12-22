# Architecture — TokenPilot (LLM Cost Optimizer)

## 1. System Architecture Diagram

```mermaid
flowchart LR
    U["Visitor Browser (Next.js App Router)"] -->|"1. Plain-English Text"| API_AI["POST /api/parse-workload"]
    U -->|"2. Manual / CSV / Draft (localStorage)"| U
    API_AI -->|"Rate Limit + $5/day Cap"| LLM["Server-Side LLM (OpenAI / Gemini / Anthropic)"]
    LLM -->|"Strict JSON + Zod Schema"| API_AI
    API_AI -->|"Extracted + AI-Inferred Badges"| U
    U -->|"3. User Reviews & Clicks Calculate"| ENGINE["Deterministic TypeScript Cost Engine"]
    ENGINE -->|"18-Model Catalog + Sequential Waterfall"| U
    U -->|"4. Generate Share Link / Save Email"| API_REP["POST /api/reports & POST /api/leads"]
    API_REP -->|"Sanitized Report (No PII)"| DB[("Supabase Postgres / Local Store")]
    API_REP -->|"Report URL Email"| EMAIL["Resend Transactional Email"]
    PUB["Public Link /report/[slug]"] -->|"Read Sanitized Report"| DB
    PUB -->|"Dynamic PNG Card"| OG["/report/[slug]/opengraph-image"]
```

## 2. Data Flow: Plain-English Input to Final Report

1. **Optional Plain-English Intake (`POST /api/parse-workload`)**:
   - The browser submits up to 2,000 characters of freeform workload description.
   - Server middleware checks a per-IP sliding-window rate limiter (`15 req / 10 min`) and checks the UTC daily LLM spend cap (`$5.00/day` hard ceiling).
   - A server-side LLM parses the text into structured JSON (`provider`, `modelId`, `monthlyRequests`, `avgInputTokens`, `avgOutputTokens`, `taskType`, `qualityRequirement`, `repeatedPrefixPercent`, `batchEligiblePercent`) plus `inferredFields[]`.
   - `validateAndNormalizeAiIntakeJson()` strips Markdown fences, parses JSON, validates with Zod, and maps unknown model IDs to catalog defaults. If anything fails, times out (12s), or no key is configured, the API returns `fallbackToManual: true` and the UI guides the user into the manual builder.
2. **Human Review & Draft Persistence**:
   - Extracted lines are displayed in an editable review card with `AI-inferred` amber badges before any dollar math runs.
   - Confirmed workloads sync into the manual `WorkloadBuilder` and auto-persist in `localStorage` (`tokenpilot_workload_draft_v1`). Users can also import OpenAI/Anthropic usage CSVs directly.
3. **Deterministic Cost Engine (`src/lib/cost-engine/calculator.ts`)**:
   - Zero LLM involvement. Runs a sequential 5-stage waterfall per workload line:
     1. **Baseline Spend** from published per-1M token pricing.
     2. **Model Downgrade** to the cheapest catalog model whose task-specific quality tier satisfies the user's requirement and context length.
     3. **Intelligent Routing** (35% of non-frontier-locked traffic routed to the cheapest small-tier model for that task).
     4. **Prompt Caching** on the *remaining* post-downgrade/post-routing traffic (98% read hits, 2% write refreshes).
     5. **Batch Processing** (50% async discount applied only to `batchEligiblePercent` of remaining post-cache spend, where supported by the target provider).
     6. **Meterline Committed Capacity** (flat 20% discount off the engineered optimised spend).
4. **Public Sharing & Lead Capture (`/api/reports`, `/api/leads`, `/report/[slug]`)**:
   - Clicking **Generate Public Report URL** persists a sanitized report (`slug`, `workloads`, `results`) in Supabase (`reports` table) or local `.data/store.json` fallback.
   - Entering an email submits `POST /api/leads` (rate-limited at `10 req / 10 min`), persists PII in the locked-down `leads` table, and sends the public URL via Resend.
   - Visiting `/report/[slug]` renders SSR HTML with dynamic Open Graph metadata and a `next/og` PNG card (`/report/[slug]/opengraph-image`) with zero PII.

## 3. Why We Chose This Stack

- **Next.js 15 App Router + TypeScript**: Unifies SSR public report pages (`/report/[slug]` with dynamic `generateMetadata` and `ImageResponse` OG images), server-only API routes for LLM keys/Supabase/Resend, and interactive React client components in one deployable repo.
- **Tailwind CSS + Custom Accessible Primitives**: Zero runtime CSS overhead, fast mobile rendering for Lighthouse targets (>=85 Performance, >=90 Accessibility), and full control over tabular-nums financial tables.
- **Recharts**: Declarative React charting for the savings-by-lever waterfall and per-workload comparison bars without shipping heavy charting runtimes.
- **Zod**: Shared runtime validation across API boundaries, localStorage draft hydration, and AI JSON output enforcement.
- **Supabase PostgreSQL + Resend**: Production persistence with strict Row-Level Security (`service_role` only on `leads` and `llm_daily_spend`) and reliable transactional email, paired with a zero-config local JSON fallback so development and CI run cleanly without secrets.

## 4. How We Keep LLM Cost and Latency Bounded

- **LLM used in one narrow step only**: Parsing plain English into JSON (~500–900 output tokens max). Cost math never touches an LLM.
- **Input & token caps**: Request payload capped at 2,000 characters; `max_tokens` capped at 900; `temperature: 0`.
- **Timeout guard**: `AbortController` aborts upstream LLM requests at 12 seconds and triggers manual fallback.
- **Per-IP rate limiting**: Sliding-window limiter blocks >15 AI intake calls per 10 minutes per IP (`429 Retry-After`).
- **Hard $5/day UTC spend ceiling**: `llm_daily_spend` checks `currentSpend + $0.02 <= $5.00` before every call and records actual/estimated spend after completion. When hit, AI intake locks until 00:00 UTC and users seamlessly fall back to the manual builder.

## 5. Scaling to 10,000 Reports a Day

To handle 10,000 reports/day (~7 req/min average, ~50–100 req/min peak):
1. **Distributed Rate Limiting & Spend Counter**: Move the in-memory sliding-window rate limiter to Upstash Redis (`@upstash/ratelimit`) so limits and the $5/day LLM budget atomic counter stay consistent across serverless Vercel isolates.
2. **Intake Response Caching & Prompt Hashing**: Hash normalized plain-English descriptions in Redis so repeated example prompts or duplicate submissions return cached Zod-validated JSON with $0 LLM spend and <15ms latency.
3. **Database Indexing & Read Replicas / Edge Caching**: Cache immutable `/report/[slug]` pages and `/report/[slug]/opengraph-image` PNG responses at the CDN edge (`Cache-Control: public, s-maxage=86400, stale-while-revalidate`) since report snapshots are immutable once generated.
4. **Async Email Queue**: Offload Resend calls and price-change alert fan-out to a background queue (Inngest / Trigger.dev / Supabase pg_cron) so `/api/leads` responds in <100ms.
5. **Pricing Catalog Versioning**: Store versioned pricing snapshots in Postgres (`pricing_snapshots`) keyed to each report so historical shared links stay reproducible even after providers change list prices.

