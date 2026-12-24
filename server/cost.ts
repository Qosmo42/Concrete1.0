export interface ModelRate {
  inputPerMillion: number;
  outputPerMillion: number;
  note: string;
}

/**
 * Published Groq list prices used only to estimate cost from token counts.
 * openai/gpt-oss-120b: Groq model page, $0.33 input / $0.71 output per million tokens.
 */
export const MODEL_RATES: Record<string, ModelRate> = {
  "openai/gpt-oss-120b": {
    inputPerMillion: 0.33,
    outputPerMillion: 0.71,
    note: "Groq list price for openai/gpt-oss-120b.",
  },
  "studio-coach": {
    inputPerMillion: 0.33,
    outputPerMillion: 0.71,
    note: "Studio demo turns are priced with the Groq list rate for openai/gpt-oss-120b so the comparison stays on one scale. No provider charge is incurred.",
  },
};

export function rateFor(model: string): ModelRate {
  return MODEL_RATES[model] ?? MODEL_RATES["studio-coach"];
}

export function estimateCostUsd(model: string, inputTokens: number, outputTokens: number): number {
  const rate = rateFor(model);
  const cost =
    (inputTokens / 1_000_000) * rate.inputPerMillion +
    (outputTokens / 1_000_000) * rate.outputPerMillion;
  return Math.round(cost * 1_000_000) / 1_000_000;
}
