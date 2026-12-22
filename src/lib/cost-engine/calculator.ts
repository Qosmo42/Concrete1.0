import {
  MODEL_CATALOG,
  PROVIDERS,
  getModelById,
  type ModelSpec,
  type QualityTier,
} from "@/lib/pricing/catalog";
import type {
  QualityRequirement,
  TaskType,
  WorkloadLine,
} from "@/lib/schemas/workload";

export const METERLINE_COMMITTED_DISCOUNT = 0.2; // Flat 20% off list price
export const ROUTING_EASY_REQUEST_SHARE = 0.35; // 35% of requests are routine/easy and routed to small model
export const CACHE_HIT_RATIO = 0.98; // 98% cache read hits, 2% cache write refreshes (5-min TTL)

export interface ModelOptionComparison {
  modelId: string;
  modelName: string;
  providerName: string;
  inputPer1M: number;
  outputPer1M: number;
  qualityTierForTask: QualityTier;
  monthlyCostUncachedUsd: number;
  savingsVsCurrentUsd: number;
  tradeoffNote: string;
  isCurrent: boolean;
  isRecommended: boolean;
}

export interface WorkloadOptimizationResult {
  workloadId: string;
  workloadName: string;
  currentModelId: string;
  currentModelName: string;
  currentProviderName: string;
  recommendedModelId: string;
  recommendedModelName: string;
  recommendedProviderName: string;
  routingTargetModelId: string | null;
  routingTargetModelName: string | null;
  baselineMonthlyUsd: number;
  downgradeSavingsUsd: number;
  routingSavingsUsd: number;
  cachingSavingsUsd: number;
  batchSavingsUsd: number;
  optimizedMonthlyUsd: number;
  meterlineSavingsUsd: number;
  afterMeterlineMonthlyUsd: number;
  totalEngineeringSavingsUsd: number;
  totalWithMeterlineSavingsUsd: number;
  annualEngineeringSavingsUsd: number;
  annualWithMeterlineSavingsUsd: number;
  savingsPercent: number;
  savingsWithMeterlinePercent: number;
  reason: string;
  topThreeOptions: ModelOptionComparison[];
  notes: string[];
}

export interface PortfolioAuditResult {
  lines: WorkloadOptimizationResult[];
  totals: {
    baselineMonthlyUsd: number;
    downgradeSavingsUsd: number;
    routingSavingsUsd: number;
    cachingSavingsUsd: number;
    batchSavingsUsd: number;
    optimizedMonthlyUsd: number;
    meterlineSavingsUsd: number;
    afterMeterlineMonthlyUsd: number;
    totalEngineeringSavingsUsd: number;
    totalWithMeterlineSavingsUsd: number;
    annualEngineeringSavingsUsd: number;
    annualWithMeterlineSavingsUsd: number;
    savingsPercent: number;
    savingsWithMeterlinePercent: number;
  };
  assumptions: string[];
}

function roundUsd(value: number): number {
  return Math.round(value * 10000) / 10000;
}

export function doesTierMeetRequirement(
  tier: QualityTier,
  requirement: QualityRequirement
): boolean {
  if (requirement === "must_stay_frontier") {
    return tier === "frontier";
  }
  if (requirement === "good_enough") {
    return tier === "frontier" || tier === "mid";
  }
  return true; // cheapest_that_works accepts frontier, mid, or small
}

export function computeRawMonthlyCost(
  model: ModelSpec,
  monthlyRequests: number,
  avgInputTokens: number,
  avgOutputTokens: number
): number {
  const inputM = (monthlyRequests * avgInputTokens) / 1_000_000;
  const outputM = (monthlyRequests * avgOutputTokens) / 1_000_000;
  return inputM * model.inputPer1M + outputM * model.outputPer1M;
}

function computeCacheSavingsForSlice(
  model: ModelSpec,
  sliceRequests: number,
  avgInputTokens: number,
  repeatedPrefixPercent: number
): number {
  if (
    !model.supportsCaching ||
    model.cacheReadPer1M === null ||
    repeatedPrefixPercent <= 0 ||
    sliceRequests <= 0
  ) {
    return 0;
  }

  const prefixFraction = repeatedPrefixPercent / 100;
  const cachedInputM =
    (sliceRequests * avgInputTokens * prefixFraction) / 1_000_000;

  const uncachedPrefixCost = cachedInputM * model.inputPer1M;
  const writeRate = model.cacheWritePer1M ?? model.inputPer1M;
  const effectiveCachedRate =
    CACHE_HIT_RATIO * model.cacheReadPer1M + (1 - CACHE_HIT_RATIO) * writeRate;
  const cachedPrefixCost = cachedInputM * effectiveCachedRate;

  return Math.max(0, uncachedPrefixCost - cachedPrefixCost);
}

function findEligibleModels(
  taskType: TaskType,
  requirement: QualityRequirement,
  totalTokensPerRequest: number
): ModelSpec[] {
  return MODEL_CATALOG.filter(
    (model) =>
      doesTierMeetRequirement(model.tierByTask[taskType], requirement) &&
      model.contextWindow >= totalTokensPerRequest
  );
}

function computeEffectiveSingleModelCost(
  model: ModelSpec,
  monthlyRequests: number,
  avgInputTokens: number,
  avgOutputTokens: number,
  repeatedPrefixPercent: number,
  batchEligiblePercent: number
): number {
  const raw = computeRawMonthlyCost(
    model,
    monthlyRequests,
    avgInputTokens,
    avgOutputTokens
  );
  const cacheSavings = computeCacheSavingsForSlice(
    model,
    monthlyRequests,
    avgInputTokens,
    repeatedPrefixPercent
  );
  const afterCache = Math.max(0, raw - cacheSavings);
  const batchSavings =
    afterCache * (batchEligiblePercent / 100) * model.batchDiscountRate;
  return Math.max(0, afterCache - batchSavings);
}

function findBestRoutingTarget(
  taskType: TaskType,
  totalTokensPerRequest: number,
  monthlyRequests: number,
  avgInputTokens: number,
  avgOutputTokens: number
): ModelSpec | null {
  const smallCandidates = MODEL_CATALOG.filter(
    (model) => model.contextWindow >= totalTokensPerRequest
  ).sort(
    (a, b) =>
      computeRawMonthlyCost(a, monthlyRequests, avgInputTokens, avgOutputTokens) -
      computeRawMonthlyCost(b, monthlyRequests, avgInputTokens, avgOutputTokens)
  );

  // Prefer models explicitly tagged small or mid for fast routing
  const smallTier = smallCandidates.find(
    (m) => m.tierByTask[taskType] === "small" || m.tierByTask[taskType] === "mid"
  );
  return smallTier ?? smallCandidates[0] ?? null;
}

function buildOneSentenceReason(params: {
  currentModel: ModelSpec;
  targetModel: ModelSpec;
  routingTarget: ModelSpec | null;
  downgradeSavings: number;
  routingSavings: number;
  cachingSavings: number;
  batchSavings: number;
  taskType: TaskType;
  qualityRequirement: QualityRequirement;
}): string {
  const {
    currentModel,
    targetModel,
    routingTarget,
    downgradeSavings,
    routingSavings,
    cachingSavings,
    batchSavings,
    taskType,
  } = params;

  const parts: string[] = [];
  if (downgradeSavings > 0.01 && targetModel.id !== currentModel.id) {
    parts.push(
      `Switch ${taskType} traffic from ${currentModel.name} to ${targetModel.name} without sacrificing required quality`
    );
  }
  if (routingSavings > 0.01 && routingTarget) {
    parts.push(
      `route ${Math.round(ROUTING_EASY_REQUEST_SHARE * 100)}% of routine requests to ${routingTarget.name}`
    );
  }
  if (cachingSavings > 0.01) {
    parts.push(`enable prompt caching on the repeated prefix`);
  }
  if (batchSavings > 0.01) {
    parts.push(`move async traffic to the 50%-off Batch API`);
  }

  if (parts.length === 0) {
    return `${currentModel.name} is already cost-optimal for your ${taskType} quality requirement and current caching/batch configuration.`;
  }

  const joined =
    parts.length === 1
      ? parts[0]
      : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
  return `${joined.charAt(0).toUpperCase() + joined.slice(1)}.`;
}

export function calculateWorkloadOptimization(
  workload: WorkloadLine
): WorkloadOptimizationResult {
  const currentModel = getModelById(workload.provider === "openai" && workload.modelId === "gpt-4" ? "gpt-4o" : workload.modelId);
  if (!currentModel) {
    throw new Error(`Unknown model ID in workload "${workload.name}": ${workload.modelId}`);
  }

  const totalTokensPerRequest = workload.avgInputTokens + workload.avgOutputTokens;
  const notes: string[] = [];

  // ---------------------------------------------------------------------------
  // Step 0: Current baseline monthly spend
  // ---------------------------------------------------------------------------
  const baselineMonthlyUsd = computeRawMonthlyCost(
    currentModel,
    workload.monthlyRequests,
    workload.avgInputTokens,
    workload.avgOutputTokens
  );

  // ---------------------------------------------------------------------------
  // Step 1: Model Downgrade (cheapest eligible model meeting quality & context)
  // Ranks candidates by effective post-cache/post-batch cost among models whose
  // raw list price does not exceed current baseline, so waterfall bars stay >= 0
  // and we never pick a list-cheaper model lacking batch/cache when another
  // eligible model yields a lower final bill.
  // ---------------------------------------------------------------------------
  const eligibleModels = findEligibleModels(
    workload.taskType,
    workload.qualityRequirement,
    totalTokensPerRequest
  );

  const rankedEligible = [...eligibleModels].sort(
    (a, b) =>
      computeEffectiveSingleModelCost(
        a,
        workload.monthlyRequests,
        workload.avgInputTokens,
        workload.avgOutputTokens,
        workload.repeatedPrefixPercent,
        workload.batchEligiblePercent
      ) -
      computeEffectiveSingleModelCost(
        b,
        workload.monthlyRequests,
        workload.avgInputTokens,
        workload.avgOutputTokens,
        workload.repeatedPrefixPercent,
        workload.batchEligiblePercent
      )
  );

  const bestCandidate = rankedEligible.find(
    (m) =>
      computeRawMonthlyCost(
        m,
        workload.monthlyRequests,
        workload.avgInputTokens,
        workload.avgOutputTokens
      ) <= baselineMonthlyUsd
  );
  let targetModel = currentModel;
  let costAfterDowngrade = baselineMonthlyUsd;
  let downgradeSavingsUsd = 0;

  if (bestCandidate && bestCandidate.id !== currentModel.id) {
    const candidateCost = computeRawMonthlyCost(
      bestCandidate,
      workload.monthlyRequests,
      workload.avgInputTokens,
      workload.avgOutputTokens
    );
    const candidateEffective = computeEffectiveSingleModelCost(
      bestCandidate,
      workload.monthlyRequests,
      workload.avgInputTokens,
      workload.avgOutputTokens,
      workload.repeatedPrefixPercent,
      workload.batchEligiblePercent
    );
    const currentEffective = computeEffectiveSingleModelCost(
      currentModel,
      workload.monthlyRequests,
      workload.avgInputTokens,
      workload.avgOutputTokens,
      workload.repeatedPrefixPercent,
      workload.batchEligiblePercent
    );
    if (candidateCost <= baselineMonthlyUsd && candidateEffective < currentEffective) {
      targetModel = bestCandidate;
      costAfterDowngrade = candidateCost;
      downgradeSavingsUsd = baselineMonthlyUsd - candidateCost;
    }
  }

  // ---------------------------------------------------------------------------
  // Step 2: Intelligent Routing (applied sequentially on remaining spend)
  // Routes 35% of easy requests to smallest model if not "must_stay_frontier"
  // and target model is not already in the "small" tier for this task.
  // ---------------------------------------------------------------------------
  let routingTarget: ModelSpec | null = null;
  let routedShare = 0;
  let routingSavingsUsd = 0;
  let costAfterRouting = costAfterDowngrade;

  if (
    workload.qualityRequirement !== "must_stay_frontier" &&
    targetModel.tierByTask[workload.taskType] !== "small"
  ) {
    const candidateSmall = findBestRoutingTarget(
      workload.taskType,
      totalTokensPerRequest,
      workload.monthlyRequests,
      workload.avgInputTokens,
      workload.avgOutputTokens
    );

    if (candidateSmall && candidateSmall.id !== targetModel.id) {
      const fullSmallCost = computeRawMonthlyCost(
        candidateSmall,
        workload.monthlyRequests,
        workload.avgInputTokens,
        workload.avgOutputTokens
      );
      if (fullSmallCost < costAfterDowngrade) {
        routingTarget = candidateSmall;
        routedShare = ROUTING_EASY_REQUEST_SHARE;
        routingSavingsUsd = routedShare * (costAfterDowngrade - fullSmallCost);
        costAfterRouting = costAfterDowngrade - routingSavingsUsd;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Step 3: Prompt Caching (applied ONLY on post-downgrade / post-routing slices)
  // Never double-counts caching on a replaced model.
  // ---------------------------------------------------------------------------
  const primarySliceWeight = 1 - routedShare;
  const primarySliceRawCost = costAfterDowngrade * primarySliceWeight;
  const primarySliceCacheSavings = computeCacheSavingsForSlice(
    targetModel,
    workload.monthlyRequests * primarySliceWeight,
    workload.avgInputTokens,
    workload.repeatedPrefixPercent
  );

  let routedSliceRawCost = 0;
  let routedSliceCacheSavings = 0;
  if (routingTarget && routedShare > 0) {
    routedSliceRawCost =
      computeRawMonthlyCost(
        routingTarget,
        workload.monthlyRequests,
        workload.avgInputTokens,
        workload.avgOutputTokens
      ) * routedShare;
    routedSliceCacheSavings = computeCacheSavingsForSlice(
      routingTarget,
      workload.monthlyRequests * routedShare,
      workload.avgInputTokens,
      workload.repeatedPrefixPercent
    );
  }

  const cachingSavingsUsd = primarySliceCacheSavings + routedSliceCacheSavings;
  const costAfterCaching = costAfterRouting - cachingSavingsUsd;

  const prefixTokenCount =
    workload.avgInputTokens * (workload.repeatedPrefixPercent / 100);
  if (workload.repeatedPrefixPercent > 0 && prefixTokenCount < 1024) {
    notes.push(
      `Repeated prefix is ~${Math.round(prefixTokenCount)} tokens; most providers require >=1,024 prefix tokens for automatic cache hits.`
    );
  }
  if (workload.repeatedPrefixPercent > 0 && !targetModel.supportsCaching) {
    notes.push(
      `${targetModel.name} does not offer a prompt caching discount, so caching savings are $0.`
    );
  }

  // ---------------------------------------------------------------------------
  // Step 4: Batch Processing (applied ONLY on post-downgrade/routing/cache spend)
  // ---------------------------------------------------------------------------
  const batchShare = workload.batchEligiblePercent / 100;
  const primarySliceAfterCache = primarySliceRawCost - primarySliceCacheSavings;
  const routedSliceAfterCache = routedSliceRawCost - routedSliceCacheSavings;

  const primaryBatchSavings =
    primarySliceAfterCache * batchShare * targetModel.batchDiscountRate;
  const routedBatchSavings = routingTarget
    ? routedSliceAfterCache * batchShare * routingTarget.batchDiscountRate
    : 0;

  const batchSavingsUsd = primaryBatchSavings + routedBatchSavings;
  const optimizedMonthlyUsd = Math.max(0, costAfterCaching - batchSavingsUsd);

  if (workload.batchEligiblePercent > 0 && targetModel.batchDiscountRate === 0) {
    notes.push(
      `${PROVIDERS[targetModel.provider].name} does not provide a 50% Batch API discount for ${targetModel.name}.`
    );
  }

  // ---------------------------------------------------------------------------
  // Step 5: Meterline Committed Capacity (flat 20% off optimised spend)
  // ---------------------------------------------------------------------------
  const meterlineSavingsUsd = optimizedMonthlyUsd * METERLINE_COMMITTED_DISCOUNT;
  const afterMeterlineMonthlyUsd = Math.max(
    0,
    optimizedMonthlyUsd - meterlineSavingsUsd
  );

  const totalEngineeringSavingsUsd = Math.max(
    0,
    baselineMonthlyUsd - optimizedMonthlyUsd
  );
  const totalWithMeterlineSavingsUsd = Math.max(
    0,
    baselineMonthlyUsd - afterMeterlineMonthlyUsd
  );

  const savingsPercent =
    baselineMonthlyUsd > 0
      ? (totalEngineeringSavingsUsd / baselineMonthlyUsd) * 100
      : 0;
  const savingsWithMeterlinePercent =
    baselineMonthlyUsd > 0
      ? (totalWithMeterlineSavingsUsd / baselineMonthlyUsd) * 100
      : 0;

  // ---------------------------------------------------------------------------
  // Top 3 model options for this line (compare eligible alternatives + current)
  // ---------------------------------------------------------------------------
  const topCandidatesMap = new Map<string, ModelSpec>();
  for (const m of rankedEligible.slice(0, 3)) {
    topCandidatesMap.set(m.id, m);
  }
  if (!topCandidatesMap.has(currentModel.id) && topCandidatesMap.size < 3) {
    topCandidatesMap.set(currentModel.id, currentModel);
  }
  // Ensure at least 3 options if catalog has more eligible models
  for (const m of rankedEligible) {
    if (topCandidatesMap.size >= 3) break;
    topCandidatesMap.set(m.id, m);
  }

  const topThreeOptions: ModelOptionComparison[] = Array.from(
    topCandidatesMap.values()
  )
    .slice(0, 3)
    .map((m) => {
      const cost = computeRawMonthlyCost(
        m,
        workload.monthlyRequests,
        workload.avgInputTokens,
        workload.avgOutputTokens
      );
      return {
        modelId: m.id,
        modelName: m.name,
        providerName: PROVIDERS[m.provider].name,
        inputPer1M: m.inputPer1M,
        outputPer1M: m.outputPer1M,
        qualityTierForTask: m.tierByTask[workload.taskType],
        monthlyCostUncachedUsd: roundUsd(cost),
        savingsVsCurrentUsd: roundUsd(baselineMonthlyUsd - cost),
        tradeoffNote: m.tradeoffNote,
        isCurrent: m.id === currentModel.id,
        isRecommended: m.id === targetModel.id,
      };
    });

  const reason = buildOneSentenceReason({
    currentModel,
    targetModel,
    routingTarget,
    downgradeSavings: downgradeSavingsUsd,
    routingSavings: routingSavingsUsd,
    cachingSavings: cachingSavingsUsd,
    batchSavings: batchSavingsUsd,
    taskType: workload.taskType,
    qualityRequirement: workload.qualityRequirement,
  });

  return {
    workloadId: workload.id,
    workloadName: workload.name,
    currentModelId: currentModel.id,
    currentModelName: currentModel.name,
    currentProviderName: PROVIDERS[currentModel.provider].name,
    recommendedModelId: targetModel.id,
    recommendedModelName: targetModel.name,
    recommendedProviderName: PROVIDERS[targetModel.provider].name,
    routingTargetModelId: routingTarget?.id ?? null,
    routingTargetModelName: routingTarget?.name ?? null,
    baselineMonthlyUsd: roundUsd(baselineMonthlyUsd),
    downgradeSavingsUsd: roundUsd(downgradeSavingsUsd),
    routingSavingsUsd: roundUsd(routingSavingsUsd),
    cachingSavingsUsd: roundUsd(cachingSavingsUsd),
    batchSavingsUsd: roundUsd(batchSavingsUsd),
    optimizedMonthlyUsd: roundUsd(optimizedMonthlyUsd),
    meterlineSavingsUsd: roundUsd(meterlineSavingsUsd),
    afterMeterlineMonthlyUsd: roundUsd(afterMeterlineMonthlyUsd),
    totalEngineeringSavingsUsd: roundUsd(totalEngineeringSavingsUsd),
    totalWithMeterlineSavingsUsd: roundUsd(totalWithMeterlineSavingsUsd),
    annualEngineeringSavingsUsd: roundUsd(totalEngineeringSavingsUsd * 12),
    annualWithMeterlineSavingsUsd: roundUsd(totalWithMeterlineSavingsUsd * 12),
    savingsPercent: Math.round(savingsPercent * 10) / 10,
    savingsWithMeterlinePercent:
      Math.round(savingsWithMeterlinePercent * 10) / 10,
    reason,
    topThreeOptions,
    notes,
  };
}

export function calculatePortfolioOptimization(
  workloads: WorkloadLine[]
): PortfolioAuditResult {
  if (workloads.length === 0) {
    throw new Error("At least one workload line is required");
  }

  const lines = workloads.map(calculateWorkloadOptimization);

  const baselineMonthlyUsd = lines.reduce((s, l) => s + l.baselineMonthlyUsd, 0);
  const downgradeSavingsUsd = lines.reduce(
    (s, l) => s + l.downgradeSavingsUsd,
    0
  );
  const routingSavingsUsd = lines.reduce((s, l) => s + l.routingSavingsUsd, 0);
  const cachingSavingsUsd = lines.reduce((s, l) => s + l.cachingSavingsUsd, 0);
  const batchSavingsUsd = lines.reduce((s, l) => s + l.batchSavingsUsd, 0);
  const optimizedMonthlyUsd = lines.reduce(
    (s, l) => s + l.optimizedMonthlyUsd,
    0
  );
  const meterlineSavingsUsd = lines.reduce(
    (s, l) => s + l.meterlineSavingsUsd,
    0
  );
  const afterMeterlineMonthlyUsd = lines.reduce(
    (s, l) => s + l.afterMeterlineMonthlyUsd,
    0
  );

  const totalEngineeringSavingsUsd = Math.max(
    0,
    baselineMonthlyUsd - optimizedMonthlyUsd
  );
  const totalWithMeterlineSavingsUsd = Math.max(
    0,
    baselineMonthlyUsd - afterMeterlineMonthlyUsd
  );

  const savingsPercent =
    baselineMonthlyUsd > 0
      ? (totalEngineeringSavingsUsd / baselineMonthlyUsd) * 100
      : 0;
  const savingsWithMeterlinePercent =
    baselineMonthlyUsd > 0
      ? (totalWithMeterlineSavingsUsd / baselineMonthlyUsd) * 100
      : 0;

  return {
    lines,
    totals: {
      baselineMonthlyUsd: roundUsd(baselineMonthlyUsd),
      downgradeSavingsUsd: roundUsd(downgradeSavingsUsd),
      routingSavingsUsd: roundUsd(routingSavingsUsd),
      cachingSavingsUsd: roundUsd(cachingSavingsUsd),
      batchSavingsUsd: roundUsd(batchSavingsUsd),
      optimizedMonthlyUsd: roundUsd(optimizedMonthlyUsd),
      meterlineSavingsUsd: roundUsd(meterlineSavingsUsd),
      afterMeterlineMonthlyUsd: roundUsd(afterMeterlineMonthlyUsd),
      totalEngineeringSavingsUsd: roundUsd(totalEngineeringSavingsUsd),
      totalWithMeterlineSavingsUsd: roundUsd(totalWithMeterlineSavingsUsd),
      annualEngineeringSavingsUsd: roundUsd(totalEngineeringSavingsUsd * 12),
      annualWithMeterlineSavingsUsd: roundUsd(totalWithMeterlineSavingsUsd * 12),
      savingsPercent: Math.round(savingsPercent * 10) / 10,
      savingsWithMeterlinePercent:
        Math.round(savingsWithMeterlinePercent * 10) / 10,
    },
    assumptions: [
      "Sequential waterfall prevents double-counting: (1) Model Downgrade -> (2) Intelligent Routing -> (3) Prompt Caching -> (4) Batch API -> (5) Meterline 20% Committed Capacity.",
      "Intelligent Routing assumes 35% of non-frontier-locked traffic consists of routine/low-complexity queries that route cleanly to a small-tier model, leaving 65% on the recommended model.",
      "Prompt Caching models a 98% cache read hit rate and 2% cache write refresh overhead using each provider's published cache read/write rates (on the post-downgrade model).",
      "Batch API savings apply the provider's published 50% async discount only to the share of post-cache spend marked batch-eligible (0% where the provider lacks a guaranteed batch discount).",
      "Meterline Committed Capacity models a flat 20% discount off list API pricing applied on top of self-serve engineering optimizations.",
      "DeepSeek pricing uses published off-peak rates; weekday UTC peak windows (01:00–04:00 & 06:00–10:00 UTC) bill at 2x.",
    ],
  };
}

