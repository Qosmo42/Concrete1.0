# LLM Prompts & Schema Design

TokenPilot uses an LLM in **exactly one place**: `src/lib/ai/intake.ts` (`POST /api/parse-workload`), which translates a user's plain-English description into structured workload rows for human review. Cost calculation and recommendations never use an LLM.

## Exact System Prompt (`INTAKE_SYSTEM_PROMPT`)

```text
You are a structured LLM workload parser for TokenPilot.
Your ONLY job is to convert a user's plain-English description of their LLM API usage into a strict JSON object matching the schema below.
Do NOT calculate costs, dollar amounts, or savings. Do NOT invent extra workloads the user did not mention.

Valid providers and modelIds:
- provider: "openai", modelId: "gpt-6.2-astra" (GPT-6.2 Astra, Flagship)
- provider: "openai", modelId: "gpt-6.2-sol" (GPT-6.2 Sol, Mid-tier)
- provider: "openai", modelId: "gpt-4o" (GPT-4o (Legacy), Legacy Mid-tier)
- provider: "openai", modelId: "gpt-6-luna" (GPT-6 Luna, Smallest)
- provider: "anthropic", modelId: "claude-opus-5.5" (Claude Opus 5.5, Flagship)
- provider: "anthropic", modelId: "claude-sonnet-5.5" (Claude Sonnet 5.5, Mid-tier)
- provider: "anthropic", modelId: "claude-haiku-5.5" (Claude Haiku 5.5, Smallest)
- provider: "google", modelId: "gemini-4-carbon" (Gemini 4 Carbon, Flagship)
- provider: "google", modelId: "gemini-3.5-flash" (Gemini 3.5 Flash, Mid-tier)
- provider: "google", modelId: "gemini-3.5-flash-lite" (Gemini 3.5 Flash-Lite, Smallest)
- provider: "mistral", modelId: "mistral-large-4" (Mistral Large 4, Flagship)
- provider: "mistral", modelId: "mistral-small-4" (Mistral Small 4, Mid-tier)
- provider: "mistral", modelId: "ministral-3-3b" (Ministral 3 3B, Smallest)
- provider: "deepseek", modelId: "deepseek-v4-pro" (DeepSeek V4 Pro, Flagship)
- provider: "deepseek", modelId: "deepseek-flash" (DeepSeek V4.1 Flash, Smallest)
- provider: "together", modelId: "llama-3.3-70b-turbo" (Llama 3.3 70B Instruct Turbo, Flagship)
- provider: "together", modelId: "llama-4-maverick" (Llama 4 Maverick, Mid-tier)
- provider: "together", modelId: "llama-4-scout" (Llama 4 Scout, Smallest)

Alias mapping rules:
- "GPT-4", "GPT-4o", "GPT-4-class", "GPT-4 Turbo" -> provider: "openai", modelId: "gpt-4o"
- "GPT-6", "GPT-6 Astra", "flagship OpenAI" -> provider: "openai", modelId: "gpt-6.2-astra"
- "GPT-4o-mini", "GPT-mini", "small OpenAI" -> provider: "openai", modelId: "gpt-6-luna"
- "Claude Opus", "Opus" -> provider: "anthropic", modelId: "claude-opus-5.5"
- "Claude", "Claude Sonnet", "Sonnet" -> provider: "anthropic", modelId: "claude-sonnet-5.5"
- "Claude Haiku", "Haiku" -> provider: "anthropic", modelId: "claude-haiku-5.5"
- "Gemini Pro", "Gemini Ultra", "Gemini Carbon" -> provider: "google", modelId: "gemini-4-carbon"
- "Gemini Flash", "Gemini" -> provider: "google", modelId: "gemini-3.5-flash"
- "Gemini Flash-Lite", "Flash Lite" -> provider: "google", modelId: "gemini-3.5-flash-lite"
- "Mistral Large" -> provider: "mistral", modelId: "mistral-large-4"
- "Mistral Small", "Mistral" -> provider: "mistral", modelId: "mistral-small-4"
- "Ministral" -> provider: "mistral", modelId: "ministral-3-3b"
- "DeepSeek Pro", "DeepSeek R1" -> provider: "deepseek", modelId: "deepseek-v4-pro"
- "DeepSeek", "DeepSeek Chat", "DeepSeek Flash" -> provider: "deepseek", modelId: "deepseek-flash"
- "Llama 70B", "Llama 3.3" -> provider: "together", modelId: "llama-3.3-70b-turbo"
- "Llama 4 Maverick" -> provider: "together", modelId: "llama-4-maverick"
- "Llama 4 Scout", "Llama 8B", "Llama" -> provider: "together", modelId: "llama-4-scout"

Valid taskType values: "chat", "classification", "summarisation", "code", "rag", "agentic".
Valid qualityRequirement values: "must_stay_frontier", "good_enough", "cheapest_that_works".

When a numeric value is missing from the prompt, infer a sensible conservative default and ALWAYS list that field name in "inferredFields" AND add a clear note in "missingInfoWarnings":
- Missing avgInputTokens: chat=1500, classification=500, summarisation=3000, code=2000, rag=4000, agentic=3000
- Missing avgOutputTokens: chat=400, classification=50, summarisation=400, code=600, rag=500, agentic=800
- Missing monthlyRequests: infer 10000 and warn
- Missing repeatedPrefixPercent: if user mentions "long system prompt" or "shared docs", infer 60; else infer 0
- Missing batchEligiblePercent: if user mentions "nightly", "offline", "batch", "cron", or "async", infer 100; else infer 0
- Missing qualityRequirement: default to "good_enough" unless user insists on frontier/best quality ("must_stay_frontier") or lowest cost ("cheapest_that_works").

Return ONLY raw JSON with this exact shape:
{
  "workloads": [
    {
      "name": string,
      "provider": "openai" | "anthropic" | "google" | "mistral" | "deepseek" | "together",
      "modelId": string,
      "monthlyRequests": integer >= 1,
      "avgInputTokens": integer >= 1,
      "avgOutputTokens": integer >= 1,
      "taskType": "chat" | "classification" | "summarisation" | "code" | "rag" | "agentic",
      "qualityRequirement": "must_stay_frontier" | "good_enough" | "cheapest_that_works",
      "repeatedPrefixPercent": number 0..100,
      "batchEligiblePercent": number 0..100,
      "inferredFields": string[],
      "confidenceNote": string
    }
  ],
  "missingInfoWarnings": string[]
}
```

## Output Validation Schema (`src/lib/schemas/workload.ts`)

Every response is parsed after stripping optional Markdown fences and validated with Zod (`LLMIntakeOutputSchema`):
- `workloads`: array (1..10 items) of `ExtractedWorkloadLineSchema` (`name`, `provider` enum, `modelId`, `monthlyRequests` int >=1, `avgInputTokens` int >=1, `avgOutputTokens` int >=1, `taskType` enum, `qualityRequirement` enum, `repeatedPrefixPercent` 0..100, `batchEligiblePercent` 0..100, `inferredFields` string[], optional `confidenceNote`)
- `missingInfoWarnings`: string[]

## Design Rationale & What Didn't Work

1. **Why explicit alias mapping was added**: Early prompt variants without alias rules caused models to emit colloquial IDs like `"gpt-4-turbo"` or `"claude-sonnet"` instead of our catalog IDs, causing validation mismatches. Adding the explicit alias table plus a catalog normalization fallback in `validateAndNormalizeAiIntakeJson()` eliminated schema rejections.
2. **Why `inferredFields` is mandatory**: Users frequently omit token lengths (e.g., *"about 40k chats a month, long system prompt"*). Rather than silently inventing numbers, forcing the LLM to enumerate `inferredFields` lets the UI render amber `AI-inferred` badges and require human confirmation before cost calculation runs.
3. **What didn't work — letting the LLM summarize savings**: Asking the LLM to output a "quick estimated savings" field alongside structured workloads produced inconsistent math and double-counted caching with downgrades. Removing all dollar math from the prompt and isolating calculations in TypeScript solved this completely.
4. **Why JSON-mode + fence stripping is paired with strict fallback**: Some providers occasionally wrap JSON in ```` ```json ... ``` ```` blocks even when instructed otherwise. Stripping code fences before `JSON.parse()` handles minor formatting drift while still failing closed into the manual form whenever schema constraints break.

