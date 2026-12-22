# Automated Tests (`TESTS.md`)

All unit tests run under **Vitest** and end-to-end browser flows run under **Playwright**.

## How to Run Tests

```bash
# Run all 13 unit & integration tests
npm test

# Run typechecking and ESLint
npm run typecheck
npm run lint

# Run end-to-end Playwright suite (installs/uses Chromium)
npx playwright test
```

## Test Inventory (13 Unit Tests + 1 E2E Spec)

### 1. `tests/unit/cost-engine.test.ts` (6 tests)
1. **Current monthly spend calculation**: Verifies `computeRawMonthlyCost` and `calculateWorkloadOptimization` compute exact baseline spend from published per-1M-token rates (`40k` req × `2,000` in / `500` out on `gpt-4o` = `$400.00/mo`).
2. **Model downgrade & quality guardrails**: Verifies `good_enough` downgrades `gpt-6.2-astra` for classification, whereas `must_stay_frontier` on `agentic` keeps the recommendation strictly in the `frontier` tier and disables small-model routing (`routingSavingsUsd === 0`).
3. **Prompt caching savings**: Verifies repeated-prefix caching calculates net savings on `claude-opus-5.5` using its real 5-min TTL write premium (`1.25x`) and discounted cache read rate (`$0.20/1M`).
4. **Batch API discount accuracy**: Verifies 50% Batch API savings apply when the selected model supports batching (`gemini-3.5-flash` beating `deepseek-v4-pro` on 100% batch-eligible summarisation), and stay `$0` on providers without a guaranteed 50% text batch discount (`deepseek-v4-pro` on frontier code).
5. **No double-counting invariant**: Audits a multi-workload portfolio and asserts `baselineMonthlyUsd - optimizedMonthlyUsd === downgrade + routing + caching + batch` to within `$0.01`, and `meterlineSavingsUsd === optimizedMonthlyUsd * 0.20`.
6. **Invalid workload input rejection**: Verifies `WorkloadLineSchema` rejects negative `monthlyRequests` and out-of-range `repeatedPrefixPercent > 100`.

### 2. `tests/unit/ai-intake.test.ts` (4 tests)
7. **Valid AI response normalization**: Verifies `validateAndNormalizeAiIntakeJson` parses structured JSON, preserves `inferredFields` markers, and retains `missingInfoWarnings`.
8. **Invalid AI response handling**: Verifies malformed JSON strings and schema-violating payloads (unknown provider, negative requests) fail validation cleanly without throwing.
9. **Manual fallback when AI is unavailable**: Verifies `parsePlainEnglishWorkload` returns `{ ok: false, code: "AI_UNAVAILABLE", fallbackToManual: true }` when server LLM keys are absent.
10. **Hard $5.00/day LLM budget cap**: Verifies `canSpendLlmBudget` blocks further AI calls once daily spend reaches `$4.99 + $0.02 > $5.00`.

### 3. `tests/unit/privacy-and-security.test.ts` (3 tests)
11. **Public report PII stripping**: Verifies `sanitizePublicReport` removes `email`, `companyName`, `role`, and `sourceIpHash` before returning public report payloads.
12. **Per-IP sliding-window rate limiting**: Verifies `checkRateLimit` allows up to the configured cap and returns `{ allowed: false, retryAfterSeconds > 0 }` on the 6th request inside the window.
13. **OpenAI/Anthropic CSV usage import**: Verifies `parseUsageCsvToWorkloads` aggregates daily CSV rows by model and computes accurate average input/output tokens and cached prefix percentages.

### 4. `tests/e2e/optimizer.spec.ts` (Playwright End-to-End)
14. **Full audit & shareable report flow**: Loads `/`, verifies hero & instant KPI rendering, adds a workload row, triggers deterministic recalculation, generates a `/report/[slug]` public URL, navigates to it, and asserts zero-PII badge and savings KPIs render.

