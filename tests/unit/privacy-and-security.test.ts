import { beforeEach, describe, expect, it } from "vitest";
import { parseUsageCsvToWorkloads } from "@/lib/csv/import-usage";
import { calculatePortfolioOptimization } from "@/lib/cost-engine/calculator";
import {
  checkRateLimit,
  resetRateLimiterForTests,
} from "@/lib/security/rate-limit";
import { sanitizePublicReport } from "@/lib/storage/repository";

describe("Privacy, Rate Limiting & CSV Import", () => {
  beforeEach(() => {
    resetRateLimiterForTests();
  });

  it("strips email, companyName, and personal metadata from public reports", () => {
    const workloads = [
      {
        id: "w1",
        name: "Support Chat",
        provider: "openai" as const,
        modelId: "gpt-4o",
        monthlyRequests: 10_000,
        avgInputTokens: 1_500,
        avgOutputTokens: 300,
        taskType: "chat" as const,
        qualityRequirement: "good_enough" as const,
        repeatedPrefixPercent: 40,
        batchEligiblePercent: 0,
      },
    ];
    const results = calculatePortfolioOptimization(workloads);

    const leakedInput = {
      slug: "abc1234567",
      title: "LLM Cost Audit Report",
      workloads,
      results,
      createdAt: new Date().toISOString(),
      email: "founder@secretstartup.io",
      companyName: "Secret Startup Inc",
      role: "CTO",
      sourceIpHash: "deadbeef1234",
    };

    const sanitized = sanitizePublicReport(leakedInput);
    const serialized = JSON.stringify(sanitized);

    expect(serialized).not.toContain("founder@secretstartup.io");
    expect(serialized).not.toContain("Secret Startup Inc");
    expect(serialized).not.toContain("deadbeef1234");
    expect(sanitized.slug).toBe("abc1234567");
  });

  it("blocks requests exceeding the per-IP sliding-window rate limit", () => {
    const key = "ai-intake:203.0.113.10";
    const now = 1_700_000_000_000;

    for (let i = 0; i < 5; i += 1) {
      const attempt = checkRateLimit(key, 5, 60_000, now + i * 100);
      expect(attempt.allowed).toBe(true);
    }

    const blocked = checkRateLimit(key, 5, 60_000, now + 1000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("parses OpenAI/Anthropic usage CSV exports into WorkloadLine entries", () => {
    const csv = [
      "model,n_requests,input_tokens,output_tokens,cached_input_tokens",
      "gpt-4o,20000,40000000,8000000,20000000",
      "claude-sonnet-5.5,10000,15000000,3000000,0",
    ].join("\n");

    const parsed = parseUsageCsvToWorkloads(csv);
    expect(parsed).toHaveLength(2);
    expect(parsed[0].provider).toBe("openai");
    expect(parsed[0].avgInputTokens).toBe(2000);
    expect(parsed[0].repeatedPrefixPercent).toBe(50);
    expect(parsed[1].provider).toBe("anthropic");
  });
});

