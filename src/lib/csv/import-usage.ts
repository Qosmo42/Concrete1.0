import { MODEL_CATALOG } from "@/lib/pricing/catalog";
import type { ProviderId, TaskType, WorkloadLine } from "@/lib/schemas/workload";

function mapCsvModelToCatalog(rawModel: string): {
  provider: ProviderId;
  modelId: string;
} {
  const normalized = rawModel.toLowerCase().trim();
  const exact = MODEL_CATALOG.find(
    (m) =>
      m.id.toLowerCase() === normalized ||
      m.name.toLowerCase() === normalized
  );
  if (exact) {
    return { provider: exact.provider, modelId: exact.id };
  }
  if (normalized.includes("gpt-4") || normalized.includes("o1") || normalized.includes("o3")) {
    return { provider: "openai", modelId: "gpt-4o" };
  }
  if (normalized.includes("astra")) {
    return { provider: "openai", modelId: "gpt-6.2-astra" };
  }
  if (normalized.includes("sol")) {
    return { provider: "openai", modelId: "gpt-6.2-sol" };
  }
  if (normalized.includes("mini") || normalized.includes("luna") || normalized.includes("nano")) {
    return { provider: "openai", modelId: "gpt-6-luna" };
  }
  if (normalized.includes("opus")) {
    return { provider: "anthropic", modelId: "claude-opus-5.5" };
  }
  if (normalized.includes("sonnet")) {
    return { provider: "anthropic", modelId: "claude-sonnet-5.5" };
  }
  if (normalized.includes("haiku")) {
    return { provider: "anthropic", modelId: "claude-haiku-5.5" };
  }
  if (normalized.includes("gemini") && normalized.includes("pro")) {
    return { provider: "google", modelId: "gemini-4-carbon" };
  }
  if (normalized.includes("gemini") && normalized.includes("lite")) {
    return { provider: "google", modelId: "gemini-3.5-flash-lite" };
  }
  if (normalized.includes("gemini")) {
    return { provider: "google", modelId: "gemini-3.5-flash" };
  }
  if (normalized.includes("mistral")) {
    return { provider: "mistral", modelId: "mistral-large-4" };
  }
  if (normalized.includes("deepseek")) {
    return { provider: "deepseek", modelId: "deepseek-v4-pro" };
  }
  if (normalized.includes("llama")) {
    return { provider: "together", modelId: "llama-3.3-70b-turbo" };
  }
  return { provider: "openai", modelId: "gpt-4o" };
}

function inferTaskFromModel(modelId: string): TaskType {
  if (modelId.includes("haiku") || modelId.includes("luna") || modelId.includes("ministral")) {
    return "classification";
  }
  if (modelId.includes("opus") || modelId.includes("astra")) {
    return "code";
  }
  return "chat";
}

/**
 * Parses OpenAI or Anthropic usage CSV exports into WorkloadLine items.
 * Aggregates rows by model name so daily exports roll up cleanly to monthly estimates.
 */
export function parseUsageCsvToWorkloads(csvText: string): WorkloadLine[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    throw new Error("CSV must include a header row and at least one usage row.");
  }

  const headers = lines[0]
    .split(",")
    .map((h) => h.trim().replace(/^"|"$/g, "").toLowerCase());

  const modelIdx = headers.findIndex((h) =>
    ["model", "model_id", "model_name"].includes(h)
  );
  const reqIdx = headers.findIndex((h) =>
    ["n_requests", "requests", "num_requests", "request_count"].includes(h)
  );
  const inIdx = headers.findIndex((h) =>
    [
      "input_tokens",
      "n_context_tokens_total",
      "prompt_tokens",
      "context_tokens",
    ].includes(h)
  );
  const outIdx = headers.findIndex((h) =>
    [
      "output_tokens",
      "n_generated_tokens_total",
      "completion_tokens",
      "generated_tokens",
    ].includes(h)
  );
  const cachedIdx = headers.findIndex((h) =>
    ["cached_input_tokens", "cache_read_input_tokens", "n_cached_context_tokens_total"].includes(h)
  );

  if (modelIdx === -1 || inIdx === -1 || outIdx === -1) {
    throw new Error(
      "Could not find required CSV columns (model, input_tokens/prompt_tokens, output_tokens/completion_tokens)."
    );
  }

  const grouped = new Map<
    string,
    { requests: number; inputTokens: number; outputTokens: number; cachedTokens: number }
  >();

  for (let i = 1; i < lines.length; i += 1) {
    const cols = lines[i].split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
    const rawModel = cols[modelIdx];
    if (!rawModel) continue;

    const reqs = reqIdx !== -1 ? Math.max(1, Number(cols[reqIdx]) || 1) : 1000;
    const inTok = Math.max(1, Number(cols[inIdx]) || 0);
    const outTok = Math.max(1, Number(cols[outIdx]) || 0);
    const cachedTok = cachedIdx !== -1 ? Math.max(0, Number(cols[cachedIdx]) || 0) : 0;

    if (inTok === 0 && outTok === 0) continue;

    const prev = grouped.get(rawModel) ?? {
      requests: 0,
      inputTokens: 0,
      outputTokens: 0,
      cachedTokens: 0,
    };
    grouped.set(rawModel, {
      requests: prev.requests + reqs,
      inputTokens: prev.inputTokens + inTok,
      outputTokens: prev.outputTokens + outTok,
      cachedTokens: prev.cachedTokens + cachedTok,
    });
  }

  if (grouped.size === 0) {
    throw new Error("No valid token usage rows were found in the CSV.");
  }

  return Array.from(grouped.entries())
    .slice(0, 10)
    .map(([rawModel, agg], index) => {
      const mapped = mapCsvModelToCatalog(rawModel);
      const avgInput = Math.max(1, Math.round(agg.inputTokens / agg.requests));
      const avgOutput = Math.max(1, Math.round(agg.outputTokens / agg.requests));
      const cachedPct =
        agg.inputTokens > 0
          ? Math.min(100, Math.round((agg.cachedTokens / agg.inputTokens) * 100))
          : 0;

      return {
        id: `csv-${index + 1}-${Date.now()}`,
        name: `Imported: ${rawModel}`,
        provider: mapped.provider,
        modelId: mapped.modelId,
        monthlyRequests: Math.round(agg.requests),
        avgInputTokens: avgInput,
        avgOutputTokens: avgOutput,
        taskType: inferTaskFromModel(mapped.modelId),
        qualityRequirement: "good_enough",
        repeatedPrefixPercent: cachedPct,
        batchEligiblePercent: 0,
      };
    });
}

