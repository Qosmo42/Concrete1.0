# Build Log (`BUILD_LOG.md`)

> **Honesty Note:** All development in this repository started on **2026-12-18**. No historical hours or fake prior days have been invented. Days 2–6 below are structured templates for the remaining days of the 6-day window (real customer interviews, credential setup, live deployment, and follow-up polish).

## Day 1 — 2026-12-18
**Hours worked:** 3
**Shipped today:** Verified live pricing across all 6 providers (OpenAI, Anthropic, Google Gemini, Mistral, DeepSeek, Together AI); built the Next.js 15 TypeScript app; implemented the deterministic 5-stage waterfall cost engine (`src/lib/cost-engine/calculator.ts`), plain-English AI intake with Zod validation and $5/day spend cap (`src/lib/ai/intake.ts`), Supabase schema + local JSON fallback, Resend email helper, rate-limited API routes, Recharts results dashboard, dynamic `/report/[id]` + `next/og` PNG cards, CSV usage importer, Vitest + Playwright tests, GitHub Actions CI, and core documentation.
**Learned:** Ranking model downgrades purely by unbatched list price can pick a provider lacking Batch API support (DeepSeek V4 Pro) over one with a 50% batch discount (Gemini 3.5 Flash) that ends up 48% cheaper overall; also learned `next/font/google` breaks offline/sandboxed `next build` unless replaced with local CSS font stacks.
**Stuck on:** External credentials (`SUPABASE_URL`, `OPENAI_API_KEY`, `RESEND_API_KEY`) and the 3 real customer interviews are not yet available in this session.
**Tomorrow:** Conduct Customer Conversation #1, wire Supabase/Resend/LLM keys in `.env.local`, and deploy preview build to Vercel.

## Day 2 — 2026-12-19
**Hours worked:** 0
**Shipped today:** [Pending — scheduled for real customer interviews #1 and #2, plus provisioning Supabase project and running `001_initial_schema.sql`.]
**Learned:** [Pending real interview findings.]
**Stuck on:** Waiting on candidate's scheduled 10–15 min customer calls and external API keys.
**Tomorrow:** Incorporate feedback from customer interviews into UI copy/assumptions and commit updates.

## Day 3 — 2026-12-20
**Hours worked:** 0
**Shipped today:** [Pending — scheduled for Customer Conversation #3 and filling in `CUSTOMER_CONVERSATIONS.md`.]
**Learned:** [Pending.]
**Stuck on:** None.
**Tomorrow:** Deploy production build to Vercel and verify live Resend email delivery.

## Day 4 — 2026-12-21
**Hours worked:** 0
**Shipped today:** [Pending — scheduled for Vercel production deployment, setting `NEXT_PUBLIC_APP_URL`, and checking dynamic OG image rendering on social card validators.]
**Learned:** [Pending.]
**Stuck on:** None.
**Tomorrow:** Run Lighthouse mobile audits on deployed URL and optimize any Performance/Accessibility bottlenecks.

## Day 5 — 2026-12-22
**Hours worked:** 0
**Shipped today:** [Pending — scheduled for Lighthouse mobile audit (>=85 Perf, >=90 Accessibility, >=90 Best Practices), recording 3+ screenshots and demo video.]
**Learned:** [Pending.]
**Stuck on:** None.
**Tomorrow:** Final submission audit, push all commits to `main`, verify green GitHub Actions CI, and submit Google Form.

## Day 6 — 2026-12-23
**Hours worked:** 0
**Shipped today:** [Pending — final pre-submission verification across live deployed URL, README links, and assignment checklist.]
**Learned:** [Pending.]
**Stuck on:** None.
**Tomorrow:** Assignment submission complete.

