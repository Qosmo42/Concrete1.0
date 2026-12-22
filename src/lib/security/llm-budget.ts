import { promises as fs } from "fs";
import path from "path";
import { getSupabaseAdmin } from "@/lib/storage/supabase";

const DEFAULT_DAILY_BUDGET_USD = 5.0;
const LOCAL_BUDGET_FILE = path.join(process.cwd(), ".data", "llm-budget.json");

// Worst-case cost reservation per intake call (2k input chars ~ 600 tokens + 1k output tokens)
export const MAX_ESTIMATED_CALL_COST_USD = 0.02;

interface DailyBudgetRecord {
  dayUtc: string;
  spendUsd: number;
  requestCount: number;
}

let memoryBudget: DailyBudgetRecord | null = null;

export function getDailyBudgetLimitUsd(): number {
  const parsed = Number(process.env.LLM_DAILY_BUDGET_USD ?? DEFAULT_DAILY_BUDGET_USD);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return DEFAULT_DAILY_BUDGET_USD;
  }
  return Math.min(parsed, DEFAULT_DAILY_BUDGET_USD); // Hard ceiling never exceeds $5/day
}

export function getUtcDayString(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

async function readLocalBudget(dayUtc: string): Promise<DailyBudgetRecord> {
  if (memoryBudget && memoryBudget.dayUtc === dayUtc) {
    return memoryBudget;
  }
  try {
    const raw = await fs.readFile(LOCAL_BUDGET_FILE, "utf8");
    const parsed = JSON.parse(raw) as DailyBudgetRecord;
    if (parsed.dayUtc === dayUtc) {
      memoryBudget = parsed;
      return parsed;
    }
  } catch {
    // File does not exist yet
  }
  const fresh: DailyBudgetRecord = { dayUtc, spendUsd: 0, requestCount: 0 };
  memoryBudget = fresh;
  return fresh;
}

async function writeLocalBudget(record: DailyBudgetRecord): Promise<void> {
  memoryBudget = record;
  try {
    await fs.mkdir(path.dirname(LOCAL_BUDGET_FILE), { recursive: true });
    await fs.writeFile(LOCAL_BUDGET_FILE, JSON.stringify(record, null, 2), "utf8");
  } catch {
    // Read-only filesystem fallback still enforces in-memory cap
  }
}

export async function canSpendLlmBudget(
  estimatedAdditionalUsd: number = MAX_ESTIMATED_CALL_COST_USD
): Promise<{
  allowed: boolean;
  currentSpendUsd: number;
  limitUsd: number;
  remainingUsd: number;
}> {
  const dayUtc = getUtcDayString();
  const limitUsd = getDailyBudgetLimitUsd();
  const supabase = getSupabaseAdmin();

  if (supabase) {
    const { data } = await supabase
      .from("llm_daily_spend")
      .select("spend_usd, request_count")
      .eq("day_utc", dayUtc)
      .maybeSingle();

    const currentSpendUsd = data ? Number(data.spend_usd) : 0;
    const allowed = currentSpendUsd + estimatedAdditionalUsd <= limitUsd;
    return {
      allowed,
      currentSpendUsd,
      limitUsd,
      remainingUsd: Math.max(0, limitUsd - currentSpendUsd),
    };
  }

  const local = await readLocalBudget(dayUtc);
  const allowed = local.spendUsd + estimatedAdditionalUsd <= limitUsd;
  return {
    allowed,
    currentSpendUsd: local.spendUsd,
    limitUsd,
    remainingUsd: Math.max(0, limitUsd - local.spendUsd),
  };
}

export async function recordLlmSpend(actualCostUsd: number): Promise<void> {
  const safeCost = Math.max(0, actualCostUsd);
  const dayUtc = getUtcDayString();
  const supabase = getSupabaseAdmin();

  if (supabase) {
    const { data } = await supabase
      .from("llm_daily_spend")
      .select("spend_usd, request_count")
      .eq("day_utc", dayUtc)
      .maybeSingle();

    const nextSpend = (data ? Number(data.spend_usd) : 0) + safeCost;
    const nextCount = (data ? Number(data.request_count) : 0) + 1;

    await supabase.from("llm_daily_spend").upsert({
      day_utc: dayUtc,
      spend_usd: nextSpend,
      request_count: nextCount,
      updated_at: new Date().toISOString(),
    });
    return;
  }

  const local = await readLocalBudget(dayUtc);
  await writeLocalBudget({
    dayUtc,
    spendUsd: Number((local.spendUsd + safeCost).toFixed(6)),
    requestCount: local.requestCount + 1,
  });
}

export function resetMemoryBudgetForTests(): void {
  memoryBudget = null;
}

