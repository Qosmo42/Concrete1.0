import { beforeEach, describe, expect, it } from "vitest";
import {
  parsePlainEnglishWorkload,
  validateAndNormalizeAiIntakeJson,
} from "@/lib/ai/intake";
import {
  canSpendLlmBudget,
  recordLlmSpend,
  resetMemoryBudgetForTests,
} from "@/lib/security/llm-budget";

describe("AI Intake Validation, Fallback & $5/day Budget Cap", () => {
  beforeEach(() => {
    resetMemoryBudgetForTests();
  });

  it("validates well-formed AI intake JSON and preserves inferred field markers", () => {
    const raw = JSON.stringify({
      workloads: [
        {
          name: "Support Bot",
          provider: "openai",
          modelId: "gpt-4o",
          monthlyRequests: 40000,
          avgInputTokens: 1800,
          avgOutputTokens: 400,
          taskType: "chat",
          qualityRequirement: "good_enough",
          repeatedPrefixPercent: 60,
          batchEligiblePercent: 0,
          inferredFields: ["avgInputTokens", "avgOutputTokens"],
          confidenceNote: "Inferred token averages for chat workload.",
        },
      ],
      missingInfoWarnings: ["Average output tokens were estimated at 400."],
    });

    const res = validateAndNormalizeAiIntakeJson(raw);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.workloads).toHaveLength(1);
      expect(res.data.workloads[0].inferredFields).toContain("avgInputTokens");
      expect(res.data.missingInfoWarnings).toHaveLength(1);
    }
  });

  it("rejects malformed JSON and schema-violating AI outputs cleanly", () => {
    const nonJson = validateAndNormalizeAiIntakeJson("Sure! Here is your data: {broken");
    expect(nonJson.ok).toBe(false);

    const wrongSchema = validateAndNormalizeAiIntakeJson(
      JSON.stringify({
        workloads: [
          {
            name: "Broken",
            provider: "unknown-provider",
            modelId: "fake",
            monthlyRequests: -5,
          },
        ],
      })
    );
    expect(wrongSchema.ok).toBe(false);
  });

  it("falls back cleanly to manual mode when no LLM API key is configured", async () => {
    const prevOpenAI = process.env.OPENAI_API_KEY;
    const prevGemini = process.env.GEMINI_API_KEY;
    const prevAnthropic = process.env.ANTHROPIC_API_KEY;
    delete process.env.OPENAI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;

    const result = await parsePlainEnglishWorkload(
      "We run 50k support chats per month on GPT-4."
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("AI_UNAVAILABLE");
      expect(result.fallbackToManual).toBe(true);
    }

    if (prevOpenAI) process.env.OPENAI_API_KEY = prevOpenAI;
    if (prevGemini) process.env.GEMINI_API_KEY = prevGemini;
    if (prevAnthropic) process.env.ANTHROPIC_API_KEY = prevAnthropic;
  });

  it("enforces the hard $5.00/day LLM spend ceiling", async () => {
    await recordLlmSpend(4.99);
    const blocked = await canSpendLlmBudget(0.02);
    expect(blocked.allowed).toBe(false);
    expect(blocked.limitUsd).toBe(5);
  });
});

