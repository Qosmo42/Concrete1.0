# Project Retrospective (`RETRO.md`)

## 1. The Hardest Bug You Hit, and How You Found It

The hardest bug surfaced in the deterministic cost engine (`src/lib/cost-engine/calculator.ts`) when testing 100% batch-eligible summarisation workloads. Initially, Step 1 (`Model Downgrade`) ranked eligible models strictly by their uncached, unbatched monthly list price. On a 50,000-request summarisation job requiring frontier quality, the engine selected DeepSeek V4 Pro ($0.66 input / $1.98 output = $105.60/month) over Gemini 3.5 Flash ($0.50 input / $3.00 output = $110.00/month), because DeepSeek was $4.40 cheaper at list rates. However, DeepSeek does not offer a 50%-off Batch API, whereas Gemini 3.5 Flash does—cutting Gemini's actual monthly bill to $55.00/month. Our unit test `calculates batch processing savings only where provider offers batch discount` caught `batchSavingsUsd === 0` immediately.

I suspect-checked the catalog first, thinking `batchDiscountRate` was missing on the model spec, then traced `calculateWorkloadOptimization()` line by line and realized list-price ranking ignored downstream batch and cache multipliers. I fixed it by adding `computeEffectiveSingleModelCost()` to rank eligible candidates by their post-cache, post-batch cost while still requiring `candidateRawCost <= baselineMonthlyUsd` so waterfall downgrade bars never go negative. This kept the sequential waterfall strictly additive with zero double-counting while picking the genuinely cheapest option.

*(~198 words)*

---

## 2. A Decision You Reversed During the Week

My initial plan was to use Groq as the sixth provider for open-weight Llama models (`Llama 3.3 70B` and `Llama 3.1 8B`), because Groq is widely associated with cheap hosted Llama inference. While verifying every rate card against official provider pricing pages on December 18, 2026, I discovered that Groq's public self-serve pricing page moved Meta Llama production models to *"Contact Sales / Enterprise custom pricing"*, publishing self-serve token prices only for alternative models like `GPT-OSS 20B/120B`.

Including guessed or third-party historical Groq Llama numbers would have violated the assignment's strict rule that every price must trace to an official pricing page without inventing prices. I reversed that choice and switched the sixth provider slot to **Together AI** (`https://www.together.ai/pricing`), which publishes transparent serverless token pricing for `Llama 3.3 70B Instruct Turbo` ($0.88/$0.88), `Llama 4 Maverick` ($0.27/$0.85), and `Llama 4 Scout` ($0.18/$0.59). I also verified Together's Batch API docs and discovered their 50% batch discount applies only to selected audio/speech endpoints rather than standard serverless Llama text models, so I conservatively set `batchDiscountRate: 0` for Together AI to keep every savings figure defensible.

*(~194 words)*

---

## 3. How Your Intake Prompt Evolved

The first version of `INTAKE_SYSTEM_PROMPT` simply listed the 18 catalog `modelId` slugs and told the LLM to map a plain-English description into JSON. Testing realistic user inputs like `"We run a support bot on GPT-4-class models, about 40k chats a month, long system prompt, and a nightly job that tags 200k tickets"` immediately exposed three failure modes. First, the model emitted `"gpt-4-turbo"` or `"claude-sonnet"` instead of our catalog IDs (`"gpt-4o"`, `"claude-sonnet-5.5"`), failing Zod validation. Second, when users omitted token counts, the model guessed numbers silently without warning the user. Third, earlier instructions occasionally caused the LLM to append commentary or Markdown code fences around the JSON.

To fix this, I added an explicit **Alias Mapping Table** directly inside the system prompt, required an `inferredFields[]` array plus `missingInfoWarnings[]` whenever defaults are used, and forbade any cost calculations in the prompt. On the TypeScript side, `validateAndNormalizeAiIntakeJson()` strips Markdown fences, enforces the Zod `LLMIntakeOutputSchema`, normalizes any unknown `modelId` to a safe provider default flagged as inferred, and triggers `fallbackToManual: true` on any parse or timeout failure.

*(~188 words)*

---

## 4. How You Used AI Coding Tools

This build was executed autonomously with AI coding assistance (Gemini / Antigravity agent) across scaffolding, deterministic engine implementation, React/Tailwind UI construction, API route handlers, unit/E2E test authoring, and technical documentation. Every external pricing figure and provider capability (OpenAI, Anthropic, Gemini, Mistral, DeepSeek, Together AI) was independently verified via live web search before writing `src/lib/pricing/catalog.ts` and `PRICING_SOURCES.md`.

We intentionally kept AI coding and runtime LLM usage strictly bounded: the deterministic TypeScript cost engine, Zod schemas, rate limiter, $5/day budget guard, and privacy sanitization were verified with 13 automated Vitest unit tests and a Playwright E2E suite rather than trusted by inspection. Two concrete moments where automated checks caught flaws that initial code generation missed were: (1) `next/font/google` failing `next build` in an offline environment due to external font downloads (fixed by switching to offline CSS font stacks), and (2) Step 1 list-price model ranking overlooking Gemini 3.5 Flash's 50% Batch API advantage over DeepSeek V4 Pro, caught by `cost-engine.test.ts`. Customer interview records in `CUSTOMER_CONVERSATIONS.md` and unexecuted deployment/credential steps are explicitly left pending rather than fabricated.

*(~192 words)*

---

## 5. Self-Rating (1–10) with Reasoning

- **Discipline — 7/10:** Shipped the full end-to-end application, schema, tests, CI, and 13 docs systematically in one focused build session, though multi-day git commit pacing and real customer interviews remain to be completed over the remaining assignment window.
- **Code Quality — 9/10:** Clean separation between Zod validation, pricing catalog, deterministic waterfall math, rate-limiting/budget guards, and React UI with zero TypeScript or ESLint errors.
- **Design Sense — 8/10:** Built a crisp, tabular-numeral developer SaaS interface with Recharts visualizations, conditional high/low-savings messaging, and dynamic OG cards without boilerplate templates.
- **Problem-Solving — 9/10:** Caught and resolved real edge cases—such as batch-aware model ranking without double-counting and offline font build failures—through automated verification.
- **Product Thinking — 8/10:** Grounded GTM, unit economics, and honest trade-offs (refusing to invent savings below $50/mo) directly in Meterline's actual lead-gen funnel, pending live user feedback from the three interviews.

*(~158 words)*

