# Model Quality Tiers by Task Type

TokenPilot assigns each model an explicit quality tier (`frontier`, `mid`, or `small`) **per task type** rather than a single global score. A model that is `small` for multi-step agentic planning can legitimately be `mid` for binary ticket classification.

## How Quality Requirements Map to Tiers
- **`must_stay_frontier`**: Eligible models must hold `frontier` tier for the selected task. Intelligent routing to small models is disabled (`0%` routed).
- **`good_enough`**: Eligible models hold `frontier` or `mid` tier for the selected task. 35% of routine requests can route to a `small`-tier model.
- **`cheapest_that_works`**: All tiers (`frontier`, `mid`, `small`) are eligible; the engine selects the lowest-cost model that satisfies the context window.

## Tier Matrix by Task Type

| Model | Chat | Classification / Extraction | Summarisation | Code Generation | RAG / Q&A | Agentic / Multi-step |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **GPT-6.2 Astra** | frontier | frontier | frontier | frontier | frontier | frontier |
| **GPT-6.2 Sol** | frontier | frontier | frontier | mid | frontier | mid |
| **GPT-4o (Legacy)** | mid | mid | mid | mid | mid | mid |
| **GPT-6 Luna** | small | mid | mid | small | small | small |
| **Claude Opus 5.5** | frontier | frontier | frontier | frontier | frontier | frontier |
| **Claude Sonnet 5.5** | frontier | frontier | frontier | frontier | frontier | mid |
| **Claude Haiku 5.5** | small | mid | mid | small | small | small |
| **Gemini 4 Carbon** | frontier | frontier | frontier | frontier | frontier | frontier |
| **Gemini 3.5 Flash** | mid | frontier | frontier | mid | mid | mid |
| **Gemini 3.5 Flash-Lite** | small | small | small | small | small | small |
| **Mistral Large 4** | frontier | frontier | frontier | mid | frontier | mid |
| **Mistral Small 4** | mid | mid | mid | small | mid | small |
| **Ministral 3 3B** | small | small | small | small | small | small |
| **DeepSeek V4 Pro** | frontier | frontier | frontier | frontier | frontier | mid |
| **DeepSeek V4.1 Flash** | mid | mid | mid | mid | mid | small |
| **Llama 3.3 70B Turbo** | mid | frontier | frontier | mid | mid | small |
| **Llama 4 Maverick** | mid | mid | mid | mid | mid | small |
| **Llama 4 Scout** | small | mid | mid | small | small | small |

## Public Benchmark & Documentation Sources

1. **Artificial Analysis Intelligence Index v5.0** (composite coding, reasoning, knowledge work, and speed/price leaderboard): https://artificialanalysis.ai/leaderboards/models
2. **Chatbot Arena / Arena.ai Crowdsourced Elo Leaderboard** (human preference on chat, coding, and instruction following): https://arena.ai/leaderboard
3. **OpenAI Model Documentation & Pricing** (`GPT-6.2 Astra` flagship vs `GPT-6.2 Sol` coding/agent mid-tier vs `GPT-6 Luna` high-volume small tier): https://openai.com/api/pricing/
4. **Anthropic Claude Models Overview** (`Opus 5.5` max reasoning/agentic vs `Sonnet 5.5` coding/chat balance vs `Haiku 5.5` low-latency triage): https://claude.com/pricing#api
5. **Google Gemini API Models & Context Caching Docs** (`Gemini 4 Carbon` reasoning vs `3.5 Flash` workhorse vs `3.5 Flash-Lite` efficiency): https://ai.google.dev/gemini-api/docs/pricing
6. **Mistral AI Models Overview** (`Large 4`, `Small 4`, and edge-scale `Ministral 3 3B`): https://mistral.ai/pricing#api-pricing
7. **DeepSeek API Model Docs** (`DeepSeek-V4-Pro` and `DeepSeek-V4.1-Flash` reasoning/coding modes): https://api-docs.deepseek.com/quick_start/pricing
8. **Meta Llama 4 & Together Serverless Docs** (`Llama 4 Maverick` 1M context MoE, `Llama 4 Scout` 10M context efficiency, `Llama 3.3 70B`): https://www.together.ai/pricing

## Where Engineering Judgment Was Applied

1. **Agentic / Multi-step strictness**: Only true flagship reasoning models (`GPT-6.2 Astra`, `Claude Opus 5.5`, `Gemini 4 Carbon`) retain `frontier` status for `agentic` tasks. Mid-tier models like `Claude Sonnet 5.5` and `DeepSeek V4 Pro` are tagged `mid` for `agentic` because multi-turn tool error compounding hurts reliability more than single-turn coding or RAG.
2. **Classification & Summarisation promotion**: Lightweight models (`GPT-6 Luna`, `Claude Haiku 5.5`, `Llama 4 Scout`) are promoted to `mid` for `classification` and `summarisation`, allowing `"good enough is fine"` workloads to unlock 10–20x savings without degrading structured JSON tagging accuracy.
3. **Legacy GPT-4o placement**: Tagged `mid` across all tasks rather than `frontier` because current mid-tier models (`GPT-6.2 Sol`, `Claude Sonnet 5.5`, `DeepSeek V4 Pro`) match or beat `GPT-4o` on Intelligence Index benchmarks at equal or lower token cost.
4. **Gemini 3.5 Flash-Lite output caveat**: Kept `small` across all tasks because internal thinking tokens count toward output billing ($2.50/1M), making it less economical on verbose generation than `GPT-6 Luna` ($0.50/1M) or `Claude Haiku 5.5` ($0.50/1M).

