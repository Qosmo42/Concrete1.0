import { describe, expect, it } from "vitest";
import {
  calculatePortfolioOptimization,
  calculateWorkloadOptimization,
  computeRawMonthlyCost,
  METERLINE_COMMITTED_DISCOUNT,
} from "@/lib/cost-engine/calculator";
import { getModelById } from "@/lib/pricing/catalog";
import { WorkloadLineSchema } from "@/lib/schemas/workload";

describe("Deterministic Cost Calculation Engine", () => {
  it("computes exact current monthly spend from published per-1M-token rates", () => {
    const gpt4o = getModelById("gpt-4o")!;
    // 40,000 req * 2,000 in = 80M input tokens -> 80 * $2.50 = $200.00
    // 40,000 req * 500 out = 20M output tokens -> 20 * $10.00 = $200.00
    // Total baseline = $400.00
    const raw = computeRawMonthlyCost(gpt4o, 40_000, 2_000, 500);
    expect(raw).toBeCloseTo(400.0, 4);

    const result = calculateWorkloadOptimization({
      id: "w1",
      name: "Support Bot",
      provider: "openai",
      modelId: "gpt-4o",
      monthlyRequests: 40_000,
      avgInputTokens: 2_000,
      avgOutputTokens: 500,
      taskType: "chat",
      qualityRequirement: "good_enough",
      repeatedPrefixPercent: 0,
      batchEligiblePercent: 0,
    });

    expect(result.baselineMonthlyUsd).toBeCloseTo(400.0, 4);
  });

  it("recommends model downgrade only when quality requirement is satisfied", () => {
    const goodEnough = calculateWorkloadOptimization({
      id: "w-good",
      name: "Tagging Job",
      provider: "openai",
      modelId: "gpt-6.2-astra",
      monthlyRequests: 100_000,
      avgInputTokens: 1_000,
      avgOutputTokens: 200,
      taskType: "classification",
      qualityRequirement: "good_enough",
      repeatedPrefixPercent: 0,
      batchEligiblePercent: 0,
    });
    expect(goodEnough.recommendedModelId).not.toBe("gpt-6.2-astra");
    expect(goodEnough.downgradeSavingsUsd).toBeGreaterThan(0);

    const frontierLocked = calculateWorkloadOptimization({
      id: "w-frontier",
      name: "Complex Agent",
      provider: "anthropic",
      modelId: "claude-opus-5.5",
      monthlyRequests: 10_000,
      avgInputTokens: 3_000,
      avgOutputTokens: 1_000,
      taskType: "agentic",
      qualityRequirement: "must_stay_frontier",
      repeatedPrefixPercent: 0,
      batchEligiblePercent: 0,
    });

    // Must stay in frontier tier for agentic (does not drop to small/mid models)
    const recommendedSpec = getModelById(frontierLocked.recommendedModelId)!;
    expect(recommendedSpec.tierByTask.agentic).toBe("frontier");
    expect(frontierLocked.routingSavingsUsd).toBe(0);
  });

  it("calculates prompt caching savings on repeated prefixes using provider cache rates", () => {
    const result = calculateWorkloadOptimization({
      id: "w-cache",
      name: "Frontier RAG",
      provider: "anthropic",
      modelId: "claude-opus-5.5",
      monthlyRequests: 50_000,
      avgInputTokens: 4_000,
      avgOutputTokens: 400,
      taskType: "agentic",
      qualityRequirement: "must_stay_frontier",
      repeatedPrefixPercent: 75,
      batchEligiblePercent: 0,
    });

    expect(result.cachingSavingsUsd).toBeGreaterThan(0);
    expect(result.optimizedMonthlyUsd).toBeLessThan(result.baselineMonthlyUsd);
  });

  it("calculates batch processing savings only where provider offers batch discount", () => {
    const openaiBatch = calculateWorkloadOptimization({
      id: "w-batch-oa",
      name: "Nightly Summarizer",
      provider: "openai",
      modelId: "gpt-6.2-astra",
      monthlyRequests: 50_000,
      avgInputTokens: 2_000,
      avgOutputTokens: 400,
      taskType: "summarisation",
      qualityRequirement: "must_stay_frontier",
      repeatedPrefixPercent: 0,
      batchEligiblePercent: 100,
    });
    expect(openaiBatch.batchSavingsUsd).toBeGreaterThan(0);

    // DeepSeek does not have a 50% Batch API discount
    const deepseekNoBatch = calculateWorkloadOptimization({
      id: "w-batch-ds",
      name: "DeepSeek Batch Check",
      provider: "deepseek",
      modelId: "deepseek-flash",
      monthlyRequests: 100_000,
      avgInputTokens: 1_000,
      avgOutputTokens: 200,
      taskType: "classification",
      qualityRequirement: "cheapest_that_works",
      repeatedPrefixPercent: 0,
      batchEligiblePercent: 100,
    });
    // Even if downgraded to ministral-3-3b (which DOES have batch), batch savings reflect the TARGET model.
    // Let's test directly when target model itself has 0% batch (e.g. deepseek-v4-pro for code where it's cheapest frontier!)
    const deepseekFrontierCode = calculateWorkloadOptimization({
      id: "w-batch-ds-code",
      name: "DeepSeek Code Frontier",
      provider: "deepseek",
      modelId: "deepseek-v4-pro",
      monthlyRequests: 50_000,
      avgInputTokens: 1_000,
      avgOutputTokens: 500,
      taskType: "code",
      qualityRequirement: "must_stay_frontier",
      repeatedPrefixPercent: 0,
      batchEligiblePercent: 100,
    });
    expect(deepseekFrontierCode.recommendedModelId).toBe("deepseek-v4-pro");
    expect(deepseekFrontierCode.batchSavingsUsd).toBe(0);
    expect(deepseekNoBatch.optimizedMonthlyUsd).toBeGreaterThan(0);
  });

  it("prevents double-counting across all levers and Meterline 20% discount", () => {
    const audit = calculatePortfolioOptimization([
      {
        id: "w-full-1",
        name: "Support Bot",
        provider: "openai",
        modelId: "gpt-6.2-astra",
        monthlyRequests: 100_000,
        avgInputTokens: 2_500,
        avgOutputTokens: 500,
        taskType: "chat",
        qualityRequirement: "good_enough",
        repeatedPrefixPercent: 70,
        batchEligiblePercent: 40,
      },
      {
        id: "w-full-2",
        name: "Ticket Classifier",
        provider: "anthropic",
        modelId: "claude-opus-5.5",
        monthlyRequests: 300_000,
        avgInputTokens: 800,
        avgOutputTokens: 80,
        taskType: "classification",
        qualityRequirement: "cheapest_that_works",
        repeatedPrefixPercent: 50,
        batchEligiblePercent: 100,
      },
    ]);

    const t = audit.totals;
    const sumEngineeringLevers =
      t.downgradeSavingsUsd +
      t.routingSavingsUsd +
      t.cachingSavingsUsd +
      t.batchSavingsUsd;

    expect(t.baselineMonthlyUsd - t.optimizedMonthlyUsd).toBeCloseTo(
      sumEngineeringLevers,
      2
    );
    expect(t.meterlineSavingsUsd).toBeCloseTo(
      t.optimizedMonthlyUsd * METERLINE_COMMITTED_DISCOUNT,
      2
    );
    expect(t.optimizedMonthlyUsd).toBeGreaterThanOrEqual(0);
    expect(t.afterMeterlineMonthlyUsd).toBeGreaterThanOrEqual(0);
    expect(t.totalWithMeterlineSavingsUsd).toBeLessThan(t.baselineMonthlyUsd);
  });

  it("rejects invalid workload inputs via Zod schema validation", () => {
    const negativeRequests = WorkloadLineSchema.safeParse({
      id: "bad-1",
      name: "Bad Workload",
      provider: "openai",
      modelId: "gpt-4o",
      monthlyRequests: -100,
      avgInputTokens: 1000,
      avgOutputTokens: 200,
      taskType: "chat",
      qualityRequirement: "good_enough",
      repeatedPrefixPercent: 120, // invalid > 100
      batchEligiblePercent: 0,
    });

    expect(negativeRequests.success).toBe(false);
  });
});

