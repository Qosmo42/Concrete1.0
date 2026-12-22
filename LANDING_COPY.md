# Landing Page Copy

## Hero Headline (8 words — <= 10 words)
Stop overpaying 40–80% on LLM API calls.

## Hero Subheadline (23 words — <= 25 words)
Describe your AI workloads in plain English and get an instant, verifiable breakdown of model downgrades, prompt caching, batching, and routing savings.

## Primary CTA Copy
Calculate My LLM Savings

## Social Proof Block (Mocked Preview — Labeled as Mocked)
> **Note:** The logos/names below are explicitly labeled as mocked placeholder social proof in the UI (`Sample teams (mocked preview)`).
- Northstar Ops
- RelayStack
- Finch DevTools
- Kestrel AI
- Cortex Support

## FAQ (5 Real Questions)

### 1. Is my data stored?
Your workload drafts stay in your browser's local storage until you explicitly click Generate Public Report URL or submit your email. Public reports store only anonymized model names, volumes, and calculated savings—never your email, company name, or prompt text.

### 2. How accurate is this?
Every price comes directly from official provider rate cards verified on December 18, 2026 (listed in `PRICING_SOURCES.md`). We apply levers sequentially to prevent double-counting, model a conservative 98% cache-hit / 2% write-refresh ratio, and exclude Batch API discounts for providers that do not guarantee 50% off text LLMs.

### 3. Does the AI calculate my savings?
No. An LLM is used strictly for optional plain-English workload extraction, and you review every field before calculating. All pricing lookups, quality-tier matching, and savings math run in deterministic, unit-tested TypeScript code.

### 4. What if I want to stay on a frontier model?
Select "Must stay frontier" on any workload line. TokenPilot will never downgrade that line to a mid-tier or small model and will disable routine-query routing, focusing strictly on prompt caching, batch APIs, and Meterline committed capacity.

### 5. How does Meterline add an extra 20% discount?
Meterline aggregates committed-use capacity across providers and pairs it with an intelligent routing gateway. That lets teams capture a flat 20% discount off list API pricing on top of engineering optimizations like caching and batching.

