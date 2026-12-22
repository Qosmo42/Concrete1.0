import { MODEL_CATALOG } from "@/lib/pricing/catalog";
import {
  LLMIntakeOutputSchema,
  type LLMIntakeOutput,
  type ProviderId,
} from "@/lib/schemas/workload";
import {
  canSpendLlmBudget,
  MAX_ESTIMATED_CALL_COST_USD,
  recordLlmSpend,
} from "@/lib/security/llm-budget";

const INTAKE_TIMEOUT_MS = 12_000;

export const INTAKE_SYSTEM_PROMPT = `You are a structured LLM workload parser for TokenPilot.
Your ONLY job is to convert a user's plain-English description of their LLM API usage into a strict JSON object matching the schema below.
Do NOT calculate costs, dollar amounts, or savings. Do NOT invent extra workloads the user did not mention.

Valid providers and modelIds:
${MODEL_CATALOG.map((m) => `- provider: "${m.provider}", modelId: "${m.id}" (${m.name}, ${m.tierLabel})`).join("\n")}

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
}`;

export type IntakeFailureCode =
  | "AI_UNAVAILABLE"
  | "BUDGET_EXCEEDED"
  | "TIMEOUT"
  | "INVALID_AI_OUTPUT"
  | "UPSTREAM_ERROR";

export type IntakeParseResult =
  | {
      ok: true;
      data: LLMIntakeOutput;
      providerUsed: string;
    }
  | {
      ok: false;
      code: IntakeFailureCode;
      message: string;
      fallbackToManual: true;
    };

/**
 * Validates and normalizes raw LLM JSON text against our Zod schema and model catalog.
 * Exported directly for deterministic unit testing of invalid/valid AI responses.
 */
export function validateAndNormalizeAiIntakeJson(
  rawText: string
): { ok: true; data: LLMIntakeOutput } | { ok: false; reason: string } {
  let parsedJson: unknown;
  try {
    const cleaned = rawText
      .trim()
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/\s*```$/, "");
    parsedJson = JSON.parse(cleaned);
  } catch {
    return { ok: false, reason: "Response was not valid JSON." };
  }

  const zodResult = LLMIntakeOutputSchema.safeParse(parsedJson);
  if (!zodResult.success) {
    return {
      ok: false,
      reason: `Schema validation failed: ${zodResult.error.issues[0]?.message ?? "invalid shape"}`,
    };
  }

  // Ensure every modelId exists in our catalog and aligns with provider
  const catalogMap = new Map(MODEL_CATALOG.map((m) => [m.id, m]));
  const normalizedWorkloads = zodResult.data.workloads.map((line) => {
    const catalogModel = catalogMap.get(line.modelId);
    if (catalogModel) {
      return {
        ...line,
        provider: catalogModel.provider as ProviderId,
      };
    }
    // Fall back to provider's mid-tier model if LLM invented a model ID
    const providerDefault = MODEL_CATALOG.find(
      (m) => m.provider === line.provider
    );
    return {
      ...line,
      modelId: providerDefault?.id ?? "gpt-4o",
      inferredFields: Array.from(new Set([...line.inferredFields, "modelId"])),
    };
  });

  return {
    ok: true,
    data: {
      workloads: normalizedWorkloads,
      missingInfoWarnings: zodResult.data.missingInfoWarnings,
    },
  };
}

async function callOpenAiIntake(
  description: string,
  apiKey: string,
  signal: AbortSignal
): Promise<{ text: string; estimatedCostUsd: number }> {
  const model = process.env.OPENAI_INTAKE_MODEL?.trim() || "gpt-4o-mini";
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      max_tokens: 900,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: INTAKE_SYSTEM_PROMPT },
        { role: "user", content: description },
      ],
    }),
    signal,
  });

  if (!response.ok) {
    throw new Error(`OpenAI HTTP ${response.status}`);
  }

  const json = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };

  const text = json.choices?.[0]?.message?.content ?? "";
  const inTok = json.usage?.prompt_tokens ?? 700;
  const outTok = json.usage?.completion_tokens ?? 400;
  const estimatedCostUsd = (inTok / 1e6) * 0.5 + (outTok / 1e6) * 2.0;
  return { text, estimatedCostUsd };
}

async function callGeminiIntake(
  description: string,
  apiKey: string,
  signal: AbortSignal
): Promise<{ text: string; estimatedCostUsd: number }> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: INTAKE_SYSTEM_PROMPT }] },
      contents: [{ role: "user", parts: [{ text: description }] }],
      generationConfig: {
        temperature: 0,
        maxOutputTokens: 900,
        responseMimeType: "application/json",
      },
    }),
    signal,
  });

  if (!response.ok) {
    throw new Error(`Gemini HTTP ${response.status}`);
  }

  const json = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  };

  const text = json.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
  const inTok = json.usageMetadata?.promptTokenCount ?? 700;
  const outTok = json.usageMetadata?.candidatesTokenCount ?? 400;
  const estimatedCostUsd = (inTok / 1e6) * 0.5 + (outTok / 1e6) * 3.0;
  return { text, estimatedCostUsd };
}

async function callAnthropicIntake(
  description: string,
  apiKey: string,
  signal: AbortSignal
): Promise<{ text: string; estimatedCostUsd: number }> {
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: "claude-3-5-haiku-latest",
      max_tokens: 900,
      temperature: 0,
      system: INTAKE_SYSTEM_PROMPT,
      messages: [{ role: "user", content: description }],
    }),
    signal,
  });

  if (!response.ok) {
    throw new Error(`Anthropic HTTP ${response.status}`);
  }

  const json = (await response.json()) as {
    content?: Array<{ text?: string }>;
    usage?: { input_tokens?: number; output_tokens?: number };
  };

  const text = json.content?.[0]?.text ?? "";
  const inTok = json.usage?.input_tokens ?? 700;
  const outTok = json.usage?.output_tokens ?? 400;
  const estimatedCostUsd = (inTok / 1e6) * 0.8 + (outTok / 1e6) * 4.0;
  return { text, estimatedCostUsd };
}

export async function parsePlainEnglishWorkload(
  description: string
): Promise<IntakeParseResult> {
  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const anthropicKey = process.env.ANTHROPIC_API_KEY?.trim();

  if (!openaiKey && !geminiKey && !anthropicKey) {
    return {
      ok: false,
      code: "AI_UNAVAILABLE",
      message:
        "AI intake is currently offline (no server LLM API key configured). Please enter or edit your workloads manually below.",
      fallbackToManual: true,
    };
  }

  const budgetCheck = await canSpendLlmBudget(MAX_ESTIMATED_CALL_COST_USD);
  if (!budgetCheck.allowed) {
    return {
      ok: false,
      code: "BUDGET_EXCEEDED",
      message: `Daily $${budgetCheck.limitUsd.toFixed(2)} AI intake safety cap reached for today. Please use the manual workload builder below.`,
      fallbackToManual: true,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), INTAKE_TIMEOUT_MS);

  try {
    let rawResult: { text: string; estimatedCostUsd: number };
    let providerUsed = "openai";

    if (openaiKey) {
      providerUsed = "openai";
      rawResult = await callOpenAiIntake(description, openaiKey, controller.signal);
    } else if (geminiKey) {
      providerUsed = "google";
      rawResult = await callGeminiIntake(description, geminiKey, controller.signal);
    } else {
      providerUsed = "anthropic";
      rawResult = await callAnthropicIntake(
        description,
        anthropicKey!,
        controller.signal
      );
    }

    await recordLlmSpend(rawResult.estimatedCostUsd);

    const validated = validateAndNormalizeAiIntakeJson(rawResult.text);
    if (!validated.ok) {
      return {
        ok: false,
        code: "INVALID_AI_OUTPUT",
        message: `AI intake returned an invalid structure (${validated.reason}). Falling back to manual entry.`,
        fallbackToManual: true,
      };
    }

    return {
      ok: true,
      data: validated.data,
      providerUsed,
    };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return {
        ok: false,
        code: "TIMEOUT",
        message:
          "AI intake timed out after 12 seconds. Please enter your workload manually below.",
        fallbackToManual: true,
      };
    }
    return {
      ok: false,
      code: "UPSTREAM_ERROR",
      message:
        "AI intake encountered an upstream provider error. Please use the manual workload builder below.",
      fallbackToManual: true,
    };
  } finally {
    clearTimeout(timer);
  }
}

