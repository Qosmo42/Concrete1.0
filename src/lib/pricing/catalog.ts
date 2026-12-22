import type { ProviderId, TaskType } from "@/lib/schemas/workload";

export type QualityTier = "frontier" | "mid" | "small";

export interface ProviderInfo {
  id: ProviderId;
  name: string;
  pricingUrl: string;
  supportsCaching: boolean;
  supportsBatch: boolean;
  notes: string;
}

export interface ModelSpec {
  id: string;
  provider: ProviderId;
  name: string;
  tierLabel: "Flagship" | "Mid-tier" | "Smallest" | "Legacy Mid-tier";
  /** Official input price in USD per 1M tokens */
  inputPer1M: number;
  /** Official output price in USD per 1M tokens */
  outputPer1M: number;
  /** Prompt caching read price in USD per 1M tokens (null if unsupported) */
  cacheReadPer1M: number | null;
  /** Prompt caching write price in USD per 1M tokens (null if unsupported or same as standard input) */
  cacheWritePer1M: number | null;
  supportsCaching: boolean;
  /** Fraction discount (e.g. 0.50 = 50% off) for async <=24h batch API */
  batchDiscountRate: number;
  contextWindow: number;
  /** Task-specific quality tier backed by MODEL_TIERS.md */
  tierByTask: Record<TaskType, QualityTier>;
  /** Short honest trade-off note for comparison UI */
  tradeoffNote: string;
  pricingSourceUrl: string;
  checkedDate: string;
}

export const PRICING_CHECKED_DATE = "2026-12-18";

export const PROVIDERS: Record<ProviderId, ProviderInfo> = {
  openai: {
    id: "openai",
    name: "OpenAI",
    pricingUrl: "https://openai.com/api/pricing/",
    supportsCaching: true,
    supportsBatch: true,
    notes: "Automatic prompt caching (90–95% read discount on GPT-6 series; 50% on GPT-4o) and 50% Batch API discount.",
  },
  anthropic: {
    id: "anthropic",
    name: "Anthropic",
    pricingUrl: "https://claude.com/pricing#api",
    supportsCaching: true,
    supportsBatch: true,
    notes: "Explicit prompt caching (1.25x 5-min write, 0.05x–0.10x read) and 50% Batch API discount that stacks with caching.",
  },
  google: {
    id: "google",
    name: "Google Gemini",
    pricingUrl: "https://ai.google.dev/gemini-api/docs/pricing",
    supportsCaching: true,
    supportsBatch: true,
    notes: "Context caching (~90–95% read discount) and 50% Batch API discount on Paid Tier.",
  },
  mistral: {
    id: "mistral",
    name: "Mistral AI",
    pricingUrl: "https://mistral.ai/pricing#api-pricing",
    supportsCaching: true,
    supportsBatch: true,
    notes: "90% cached-input discount on Large/Small tiers and 50% Batch API discount.",
  },
  deepseek: {
    id: "deepseek",
    name: "DeepSeek",
    pricingUrl: "https://api-docs.deepseek.com/quick_start/pricing",
    supportsCaching: true,
    supportsBatch: false,
    notes: "Automatic context cache hits ($0.003–$0.022/1M off-peak). Peak rates (01–04, 06–10 UTC Mon–Fri) are 2x off-peak; no separate 24h Batch API.",
  },
  together: {
    id: "together",
    name: "Together AI (Open-Weight)",
    pricingUrl: "https://www.together.ai/pricing",
    supportsCaching: false,
    supportsBatch: false,
    notes: "Serverless Meta Llama hosting with low flat per-token rates; standard text LLMs do not carry a guaranteed 50% batch or cache discount.",
  },
};

export const MODEL_CATALOG: ModelSpec[] = [
  // ---------------------------------------------------------------------------
  // OpenAI (Flagship, Mid-tier, Legacy GPT-4o baseline, Smallest)
  // ---------------------------------------------------------------------------
  {
    id: "gpt-6.2-astra",
    provider: "openai",
    name: "GPT-6.2 Astra",
    tierLabel: "Flagship",
    inputPer1M: 8.0,
    outputPer1M: 40.0,
    cacheReadPer1M: 0.4,
    cacheWritePer1M: 8.0,
    supportsCaching: true,
    batchDiscountRate: 0.5,
    contextWindow: 272_000,
    tierByTask: {
      chat: "frontier",
      classification: "frontier",
      summarisation: "frontier",
      code: "frontier",
      rag: "frontier",
      agentic: "frontier",
    },
    tradeoffNote: "Maximum OpenAI reasoning depth; overkill and expensive for routine chat, classification, or extraction.",
    pricingSourceUrl: "https://openai.com/api/pricing/",
    checkedDate: PRICING_CHECKED_DATE,
  },
  {
    id: "gpt-6.2-sol",
    provider: "openai",
    name: "GPT-6.2 Sol",
    tierLabel: "Mid-tier",
    inputPer1M: 2.0,
    outputPer1M: 10.0,
    cacheReadPer1M: 0.1,
    cacheWritePer1M: 2.0,
    supportsCaching: true,
    batchDiscountRate: 0.5,
    contextWindow: 272_000,
    tierByTask: {
      chat: "frontier",
      classification: "frontier",
      summarisation: "frontier",
      code: "mid",
      rag: "frontier",
      agentic: "mid",
    },
    tradeoffNote: "75% cheaper than Astra while maintaining high coding and multi-turn chat accuracy.",
    pricingSourceUrl: "https://openai.com/api/pricing/",
    checkedDate: PRICING_CHECKED_DATE,
  },
  {
    id: "gpt-4o",
    provider: "openai",
    name: "GPT-4o (Legacy)",
    tierLabel: "Legacy Mid-tier",
    inputPer1M: 2.5,
    outputPer1M: 10.0,
    cacheReadPer1M: 1.25,
    cacheWritePer1M: 2.5,
    supportsCaching: true,
    batchDiscountRate: 0.5,
    contextWindow: 128_000,
    tierByTask: {
      chat: "mid",
      classification: "mid",
      summarisation: "mid",
      code: "mid",
      rag: "mid",
      agentic: "mid",
    },
    tradeoffNote: "Widely deployed legacy baseline; outperformed on price and cache discount by newer mid-tier models.",
    pricingSourceUrl: "https://openai.com/api/pricing/",
    checkedDate: PRICING_CHECKED_DATE,
  },
  {
    id: "gpt-6-luna",
    provider: "openai",
    name: "GPT-6 Luna",
    tierLabel: "Smallest",
    inputPer1M: 0.1,
    outputPer1M: 0.5,
    cacheReadPer1M: 0.01,
    cacheWritePer1M: 0.1,
    supportsCaching: true,
    batchDiscountRate: 0.5,
    contextWindow: 128_000,
    tierByTask: {
      chat: "small",
      classification: "mid",
      summarisation: "mid",
      code: "small",
      rag: "small",
      agentic: "small",
    },
    tradeoffNote: "Ultra-low latency and cost; strong on classification and short summaries, weaker on complex multi-step code.",
    pricingSourceUrl: "https://openai.com/api/pricing/",
    checkedDate: PRICING_CHECKED_DATE,
  },

  // ---------------------------------------------------------------------------
  // Anthropic (Flagship, Mid-tier, Smallest)
  // ---------------------------------------------------------------------------
  {
    id: "claude-opus-5.5",
    provider: "anthropic",
    name: "Claude Opus 5.5",
    tierLabel: "Flagship",
    inputPer1M: 4.0,
    outputPer1M: 20.0,
    cacheReadPer1M: 0.2,
    cacheWritePer1M: 5.0, // 1.25x 5-min TTL
    supportsCaching: true,
    batchDiscountRate: 0.5,
    contextWindow: 1_000_000,
    tierByTask: {
      chat: "frontier",
      classification: "frontier",
      summarisation: "frontier",
      code: "frontier",
      rag: "frontier",
      agentic: "frontier",
    },
    tradeoffNote: "Top-tier coding and long-horizon agent reliability; 2x the cost of Sonnet 5.5.",
    pricingSourceUrl: "https://claude.com/pricing#api",
    checkedDate: PRICING_CHECKED_DATE,
  },
  {
    id: "claude-sonnet-5.5",
    provider: "anthropic",
    name: "Claude Sonnet 5.5",
    tierLabel: "Mid-tier",
    inputPer1M: 2.0,
    outputPer1M: 10.0,
    cacheReadPer1M: 0.1,
    cacheWritePer1M: 2.5,
    supportsCaching: true,
    batchDiscountRate: 0.5,
    contextWindow: 1_000_000,
    tierByTask: {
      chat: "frontier",
      classification: "frontier",
      summarisation: "frontier",
      code: "frontier",
      rag: "frontier",
      agentic: "mid",
    },
    tradeoffNote: "Best Anthropic balance for production coding, RAG, and chat at half Opus pricing.",
    pricingSourceUrl: "https://claude.com/pricing#api",
    checkedDate: PRICING_CHECKED_DATE,
  },
  {
    id: "claude-haiku-5.5",
    provider: "anthropic",
    name: "Claude Haiku 5.5",
    tierLabel: "Smallest",
    inputPer1M: 0.1,
    outputPer1M: 0.5,
    cacheReadPer1M: 0.01,
    cacheWritePer1M: 0.125,
    supportsCaching: true,
    batchDiscountRate: 0.5,
    contextWindow: 1_000_000,
    tierByTask: {
      chat: "small",
      classification: "mid",
      summarisation: "mid",
      code: "small",
      rag: "small",
      agentic: "small",
    },
    tradeoffNote: "20x cheaper than Sonnet 5.5; ideal for routing, tagging, and high-throughput support triage (<=100k ctx rate).",
    pricingSourceUrl: "https://claude.com/pricing#api",
    checkedDate: PRICING_CHECKED_DATE,
  },

  // ---------------------------------------------------------------------------
  // Google Gemini (Flagship, Mid-tier, Smallest)
  // ---------------------------------------------------------------------------
  {
    id: "gemini-4-carbon",
    provider: "google",
    name: "Gemini 4 Carbon",
    tierLabel: "Flagship",
    inputPer1M: 4.0,
    outputPer1M: 20.0,
    cacheReadPer1M: 0.2,
    cacheWritePer1M: 4.0,
    supportsCaching: true,
    batchDiscountRate: 0.5,
    contextWindow: 1_000_000,
    tierByTask: {
      chat: "frontier",
      classification: "frontier",
      summarisation: "frontier",
      code: "frontier",
      rag: "frontier",
      agentic: "frontier",
    },
    tradeoffNote: "Frontier multimodal reasoning and long-context synthesis; higher output cost due to thinking tokens.",
    pricingSourceUrl: "https://ai.google.dev/gemini-api/docs/pricing",
    checkedDate: PRICING_CHECKED_DATE,
  },
  {
    id: "gemini-3.5-flash",
    provider: "google",
    name: "Gemini 3.5 Flash",
    tierLabel: "Mid-tier",
    inputPer1M: 0.5,
    outputPer1M: 3.0,
    cacheReadPer1M: 0.05,
    cacheWritePer1M: 0.5,
    supportsCaching: true,
    batchDiscountRate: 0.5,
    contextWindow: 1_000_000,
    tierByTask: {
      chat: "mid",
      classification: "frontier",
      summarisation: "frontier",
      code: "mid",
      rag: "mid",
      agentic: "mid",
    },
    tradeoffNote: "High speed and 1M context at 85% below flagship rates; slight edge-case drop on hard agentic planning.",
    pricingSourceUrl: "https://ai.google.dev/gemini-api/docs/pricing",
    checkedDate: PRICING_CHECKED_DATE,
  },
  {
    id: "gemini-3.5-flash-lite",
    provider: "google",
    name: "Gemini 3.5 Flash-Lite",
    tierLabel: "Smallest",
    inputPer1M: 0.3,
    outputPer1M: 2.5,
    cacheReadPer1M: 0.03,
    cacheWritePer1M: 0.3,
    supportsCaching: true,
    batchDiscountRate: 0.5,
    contextWindow: 1_000_000,
    tierByTask: {
      chat: "small",
      classification: "small",
      summarisation: "small",
      code: "small",
      rag: "small",
      agentic: "small",
    },
    tradeoffNote: "Fast low-cost Gemini tier; output tokens include internal thinking tokens so verbose outputs add up.",
    pricingSourceUrl: "https://ai.google.dev/gemini-api/docs/pricing",
    checkedDate: PRICING_CHECKED_DATE,
  },

  // ---------------------------------------------------------------------------
  // Mistral AI (Flagship, Mid-tier, Smallest)
  // ---------------------------------------------------------------------------
  {
    id: "mistral-large-4",
    provider: "mistral",
    name: "Mistral Large 4",
    tierLabel: "Flagship",
    inputPer1M: 1.36,
    outputPer1M: 4.18,
    cacheReadPer1M: 0.14,
    cacheWritePer1M: 1.36,
    supportsCaching: true,
    batchDiscountRate: 0.5,
    contextWindow: 256_000,
    tierByTask: {
      chat: "frontier",
      classification: "frontier",
      summarisation: "frontier",
      code: "mid",
      rag: "frontier",
      agentic: "mid",
    },
    tradeoffNote: "Strong multilingual and European-compliant frontier option at roughly one-third the price of US flagships.",
    pricingSourceUrl: "https://mistral.ai/pricing#api-pricing",
    checkedDate: PRICING_CHECKED_DATE,
  },
  {
    id: "mistral-small-4",
    provider: "mistral",
    name: "Mistral Small 4",
    tierLabel: "Mid-tier",
    inputPer1M: 0.15,
    outputPer1M: 0.6,
    cacheReadPer1M: 0.015,
    cacheWritePer1M: 0.15,
    supportsCaching: true,
    batchDiscountRate: 0.5,
    contextWindow: 128_000,
    tierByTask: {
      chat: "mid",
      classification: "mid",
      summarisation: "mid",
      code: "small",
      rag: "mid",
      agentic: "small",
    },
    tradeoffNote: "Very cost-effective for enterprise RAG, structured JSON extraction, and European-language chat.",
    pricingSourceUrl: "https://mistral.ai/pricing#api-pricing",
    checkedDate: PRICING_CHECKED_DATE,
  },
  {
    id: "ministral-3-3b",
    provider: "mistral",
    name: "Ministral 3 3B",
    tierLabel: "Smallest",
    inputPer1M: 0.1,
    outputPer1M: 0.1,
    cacheReadPer1M: null,
    cacheWritePer1M: null,
    supportsCaching: false,
    batchDiscountRate: 0.5,
    contextWindow: 128_000,
    tierByTask: {
      chat: "small",
      classification: "small",
      summarisation: "small",
      code: "small",
      rag: "small",
      agentic: "small",
    },
    tradeoffNote: "Cheapest output rate across major APIs ($0.10/1M), suited strictly to simple classification or short tagging.",
    pricingSourceUrl: "https://mistral.ai/pricing#api-pricing",
    checkedDate: PRICING_CHECKED_DATE,
  },

  // ---------------------------------------------------------------------------
  // DeepSeek (Flagship & Mid/Small — Off-Peak list rates; Peak is 2x)
  // ---------------------------------------------------------------------------
  {
    id: "deepseek-v4-pro",
    provider: "deepseek",
    name: "DeepSeek V4 Pro",
    tierLabel: "Flagship",
    inputPer1M: 0.66,
    outputPer1M: 1.98,
    cacheReadPer1M: 0.022,
    cacheWritePer1M: 0.66,
    supportsCaching: true,
    batchDiscountRate: 0,
    contextWindow: 1_000_000,
    tierByTask: {
      chat: "frontier",
      classification: "frontier",
      summarisation: "frontier",
      code: "frontier",
      rag: "frontier",
      agentic: "mid",
    },
    tradeoffNote: "Exceptional price-to-intelligence (off-peak rate shown; 01–04 & 06–10 UTC weekdays cost 2x). Check data residency policies.",
    pricingSourceUrl: "https://api-docs.deepseek.com/quick_start/pricing",
    checkedDate: PRICING_CHECKED_DATE,
  },
  {
    id: "deepseek-flash",
    provider: "deepseek",
    name: "DeepSeek V4.1 Flash",
    tierLabel: "Smallest",
    inputPer1M: 0.15,
    outputPer1M: 0.6,
    cacheReadPer1M: 0.003,
    cacheWritePer1M: 0.15,
    supportsCaching: true,
    batchDiscountRate: 0,
    contextWindow: 1_000_000,
    tierByTask: {
      chat: "mid",
      classification: "mid",
      summarisation: "mid",
      code: "mid",
      rag: "mid",
      agentic: "small",
    },
    tradeoffNote: "Industry-lowest cache hit price ($0.003/1M off-peak); 2x during peak UTC windows and no 24h Batch API discount.",
    pricingSourceUrl: "https://api-docs.deepseek.com/quick_start/pricing",
    checkedDate: PRICING_CHECKED_DATE,
  },

  // ---------------------------------------------------------------------------
  // Together AI — Open-Weight Meta Llama Models (Flagship, Mid-tier, Smallest)
  // ---------------------------------------------------------------------------
  {
    id: "llama-3.3-70b-turbo",
    provider: "together",
    name: "Llama 3.3 70B Instruct Turbo",
    tierLabel: "Flagship",
    inputPer1M: 0.88,
    outputPer1M: 0.88,
    cacheReadPer1M: null,
    cacheWritePer1M: null,
    supportsCaching: false,
    batchDiscountRate: 0,
    contextWindow: 128_000,
    tierByTask: {
      chat: "mid",
      classification: "frontier",
      summarisation: "frontier",
      code: "mid",
      rag: "mid",
      agentic: "small",
    },
    tradeoffNote: "Open-weight 70B workhorse with symmetric input/output pricing; no native prompt caching discount.",
    pricingSourceUrl: "https://www.together.ai/pricing",
    checkedDate: PRICING_CHECKED_DATE,
  },
  {
    id: "llama-4-maverick",
    provider: "together",
    name: "Llama 4 Maverick",
    tierLabel: "Mid-tier",
    inputPer1M: 0.27,
    outputPer1M: 0.85,
    cacheReadPer1M: null,
    cacheWritePer1M: null,
    supportsCaching: false,
    batchDiscountRate: 0,
    contextWindow: 1_000_000,
    tierByTask: {
      chat: "mid",
      classification: "mid",
      summarisation: "mid",
      code: "mid",
      rag: "mid",
      agentic: "small",
    },
    tradeoffNote: "1M-context MoE open-weight model at low flat rates; lacks native cache read discounts.",
    pricingSourceUrl: "https://www.together.ai/pricing",
    checkedDate: PRICING_CHECKED_DATE,
  },
  {
    id: "llama-4-scout",
    provider: "together",
    name: "Llama 4 Scout",
    tierLabel: "Smallest",
    inputPer1M: 0.18,
    outputPer1M: 0.59,
    cacheReadPer1M: null,
    cacheWritePer1M: null,
    supportsCaching: false,
    batchDiscountRate: 0,
    contextWindow: 10_000_000,
    tierByTask: {
      chat: "small",
      classification: "mid",
      summarisation: "mid",
      code: "small",
      rag: "small",
      agentic: "small",
    },
    tradeoffNote: "10M context window open-weight efficiency model; strong for massive-context extraction at low cost.",
    pricingSourceUrl: "https://www.together.ai/pricing",
    checkedDate: PRICING_CHECKED_DATE,
  },
];

export function getModelById(modelId: string): ModelSpec | undefined {
  return MODEL_CATALOG.find((m) => m.id === modelId);
}

export function getModelsByProvider(provider: ProviderId): ModelSpec[] {
  return MODEL_CATALOG.filter((m) => m.provider === provider);
}

