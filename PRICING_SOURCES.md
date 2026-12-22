# Pricing Sources

All prices in TokenPilot are denominated in **USD per 1 million tokens** and were verified directly from official provider documentation on **2026-12-18**.

## OpenAI
- GPT-6.2 Astra: input $8.00 / output $40.00 per 1M tokens — https://openai.com/api/pricing/ — checked 2026-12-18
- GPT-6.2 Sol: input $2.00 / output $10.00 per 1M tokens — https://openai.com/api/pricing/ — checked 2026-12-18
- GPT-4o (Legacy baseline): input $2.50 / output $10.00 per 1M tokens — https://openai.com/api/pricing/ — checked 2026-12-18
- GPT-6 Luna: input $0.10 / output $0.50 per 1M tokens — https://openai.com/api/pricing/ — checked 2026-12-18
- Prompt caching: GPT-6.2 Astra read $0.40 / GPT-6.2 Sol read $0.10 / GPT-4o read $1.25 / GPT-6 Luna read $0.01 per 1M tokens (no extra write fee) — https://openai.com/api/pricing/ — checked 2026-12-18
- Batch API: 50% discount on input and output tokens (24h async turnaround) — https://openai.com/api/pricing/ — checked 2026-12-18

## Anthropic
- Claude Opus 5.5: input $4.00 / output $20.00 per 1M tokens — https://claude.com/pricing#api — checked 2026-12-18
- Claude Sonnet 5.5: input $2.00 / output $10.00 per 1M tokens — https://claude.com/pricing#api — checked 2026-12-18
- Claude Haiku 5.5 (<=100k context): input $0.10 / output $0.50 per 1M tokens — https://claude.com/pricing#api — checked 2026-12-18
- Prompt caching (5-min TTL): Opus write $5.00 / read $0.20; Sonnet write $2.50 / read $0.10; Haiku write $0.125 / read $0.01 per 1M tokens — https://claude.com/pricing#api — checked 2026-12-18
- Batch API: 50% discount on all standard input and output tokens (stacks with prompt caching) — https://claude.com/pricing#api — checked 2026-12-18

## Google Gemini
- Gemini 4 Carbon: input $4.00 / output $20.00 per 1M tokens — https://ai.google.dev/gemini-api/docs/pricing — checked 2026-12-18
- Gemini 3.5 Flash: input $0.50 / output $3.00 per 1M tokens — https://ai.google.dev/gemini-api/docs/pricing — checked 2026-12-18
- Gemini 3.5 Flash-Lite: input $0.30 / output $2.50 per 1M tokens — https://ai.google.dev/gemini-api/docs/pricing — checked 2026-12-18
- Context caching: Carbon read $0.20 / Flash read $0.05 / Flash-Lite read $0.03 per 1M tokens (~90–95% read discount) — https://ai.google.dev/gemini-api/docs/pricing — checked 2026-12-18
- Batch API: 50% discount on input and output tokens on Paid Tier — https://ai.google.dev/gemini-api/docs/pricing — checked 2026-12-18

## Mistral AI
- Mistral Large 4: input $1.36 / output $4.18 per 1M tokens — https://mistral.ai/pricing#api-pricing — checked 2026-12-18
- Mistral Small 4: input $0.15 / output $0.60 per 1M tokens — https://mistral.ai/pricing#api-pricing — checked 2026-12-18
- Ministral 3 3B: input $0.10 / output $0.10 per 1M tokens — https://mistral.ai/pricing#api-pricing — checked 2026-12-18
- Prompt caching: Mistral Large 4 cached read $0.14 / Mistral Small 4 cached read $0.015 per 1M tokens (~90% discount); Ministral 3 3B caching N/A — https://mistral.ai/pricing#api-pricing — checked 2026-12-18
- Batch API: 50% discount on standard list rates — https://mistral.ai/pricing#api-pricing — checked 2026-12-18

## DeepSeek
- DeepSeek V4 Pro (off-peak): input $0.66 / output $1.98 per 1M tokens (peak 01–04 & 06–10 UTC Mon–Fri is 2x: $1.32 / $3.96) — https://api-docs.deepseek.com/quick_start/pricing — checked 2026-12-18
- DeepSeek V4.1 Flash (off-peak): input $0.15 / output $0.60 per 1M tokens (peak is 2x: $0.30 / $1.20) — https://api-docs.deepseek.com/quick_start/pricing — checked 2026-12-18
- Context caching: V4 Pro cache hit $0.022 / V4.1 Flash cache hit $0.003 per 1M tokens (off-peak) — https://api-docs.deepseek.com/quick_start/pricing — checked 2026-12-18
- Batch API: No separate 50%-off 24h Batch API modeled (0% discount) — https://api-docs.deepseek.com/quick_start/pricing — checked 2026-12-18

## Together AI (Open-Weight Meta Llama)
- Llama 3.3 70B Instruct Turbo: input $0.88 / output $0.88 per 1M tokens — https://www.together.ai/pricing — checked 2026-12-18
- Llama 4 Maverick: input $0.27 / output $0.85 per 1M tokens — https://www.together.ai/pricing — checked 2026-12-18
- Llama 4 Scout: input $0.18 / output $0.59 per 1M tokens — https://www.together.ai/pricing — checked 2026-12-18
- Prompt caching & Batch API: Together serverless text Llama models do not advertise a guaranteed 50% LLM batch discount or native cache-read rate (only selected audio/speech endpoints carry the 50% batch discount per Together Batch docs), so both are conservatively modeled at 0% — https://www.together.ai/pricing — checked 2026-12-18

