import { promises as fs } from "fs";
import path from "path";
import { nanoid } from "nanoid";
import type { PortfolioAuditResult } from "@/lib/cost-engine/calculator";
import type { LeadCaptureRequest, WorkloadLine } from "@/lib/schemas/workload";
import { getSupabaseAdmin } from "@/lib/storage/supabase";

const LOCAL_STORE_FILE = path.join(process.cwd(), ".data", "store.json");

export interface PublicReportRecord {
  slug: string;
  title: string;
  workloads: WorkloadLine[];
  results: PortfolioAuditResult;
  createdAt: string;
}

interface StoredLeadRecord {
  id: string;
  reportSlug: string | null;
  email: string;
  companyName: string | null;
  role: string | null;
  monthlySpendBand: string | null;
  wantsMeterlineCall: boolean;
  wantsPriceAlerts: boolean;
  sourceIpHash: string;
  createdAt: string;
}

interface LocalStoreShape {
  reports: PublicReportRecord[];
  leads: StoredLeadRecord[];
}

async function readLocalStore(): Promise<LocalStoreShape> {
  try {
    const raw = await fs.readFile(LOCAL_STORE_FILE, "utf8");
    const parsed = JSON.parse(raw) as LocalStoreShape;
    return {
      reports: Array.isArray(parsed.reports) ? parsed.reports : [],
      leads: Array.isArray(parsed.leads) ? parsed.leads : [],
    };
  } catch {
    return { reports: [], leads: [] };
  }
}

async function writeLocalStore(store: LocalStoreShape): Promise<void> {
  await fs.mkdir(path.dirname(LOCAL_STORE_FILE), { recursive: true });
  await fs.writeFile(LOCAL_STORE_FILE, JSON.stringify(store, null, 2), "utf8");
}

/**
 * Explicitly strips any unexpected PII fields from a public report object.
 * Public reports must never expose email addresses, company names, roles, or IPs.
 */
export function sanitizePublicReport(
  raw: PublicReportRecord & Record<string, unknown>
): PublicReportRecord {
  return {
    slug: String(raw.slug),
    title: String(raw.title || "LLM Cost Audit Report"),
    workloads: raw.workloads,
    results: raw.results,
    createdAt: String(raw.createdAt),
  };
}

export async function createPublicReport(params: {
  title?: string;
  workloads: WorkloadLine[];
  results: PortfolioAuditResult;
}): Promise<{ report: PublicReportRecord; storageMode: "supabase" | "local" }> {
  const slug = nanoid(10);
  const createdAt = new Date().toISOString();
  const title = params.title?.trim() || "LLM Cost Audit Report";

  const report: PublicReportRecord = {
    slug,
    title,
    workloads: params.workloads,
    results: params.results,
    createdAt,
  };

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { error } = await supabase.from("reports").insert({
      slug,
      title,
      workloads_json: params.workloads,
      results_json: params.results,
      total_current_monthly_usd: params.results.totals.baselineMonthlyUsd,
      total_optimized_monthly_usd: params.results.totals.optimizedMonthlyUsd,
      total_meterline_monthly_usd: params.results.totals.afterMeterlineMonthlyUsd,
      monthly_savings_usd: params.results.totals.totalEngineeringSavingsUsd,
      annual_savings_usd: params.results.totals.annualEngineeringSavingsUsd,
      savings_percent: params.results.totals.savingsPercent,
      created_at: createdAt,
    });

    if (error) {
      throw new Error(`Supabase report insert failed: ${error.message}`);
    }
    return { report, storageMode: "supabase" };
  }

  const store = await readLocalStore();
  store.reports.unshift(report);
  // Keep local dev store bounded
  store.reports = store.reports.slice(0, 500);
  await writeLocalStore(store);

  return { report, storageMode: "local" };
}

export async function getPublicReportBySlug(
  slug: string
): Promise<PublicReportRecord | null> {
  if (!slug || !/^[A-Za-z0-9_-]{4,40}$/.test(slug)) {
    return null;
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase
      .from("reports")
      .select("slug, title, workloads_json, results_json, created_at")
      .eq("slug", slug)
      .maybeSingle();

    if (error || !data) {
      return null;
    }

    return sanitizePublicReport({
      slug: data.slug,
      title: data.title,
      workloads: data.workloads_json as WorkloadLine[],
      results: data.results_json as PortfolioAuditResult,
      createdAt: data.created_at,
    });
  }

  const store = await readLocalStore();
  const found = store.reports.find((r) => r.slug === slug);
  return found ? sanitizePublicReport(found as PublicReportRecord & Record<string, unknown>) : null;
}

export async function saveLeadRecord(params: {
  input: LeadCaptureRequest;
  sourceIpHash: string;
}): Promise<{ leadId: string; storageMode: "supabase" | "local" }> {
  const { input, sourceIpHash } = params;
  const supabase = getSupabaseAdmin();
  const createdAt = new Date().toISOString();

  if (supabase) {
    let reportId: string | null = null;
    if (input.reportSlug) {
      const { data: reportRow } = await supabase
        .from("reports")
        .select("id")
        .eq("slug", input.reportSlug)
        .maybeSingle();
      reportId = reportRow?.id ?? null;
    }

    const { data, error } = await supabase
      .from("leads")
      .insert({
        report_id: reportId,
        email: input.email.toLowerCase(),
        company_name: input.companyName?.trim() || null,
        role: input.role?.trim() || null,
        monthly_spend_band: input.monthlySpendBand ?? null,
        wants_meterline_call: input.wantsMeterlineCall,
        wants_price_alerts: input.wantsPriceAlerts,
        source_ip_hash: sourceIpHash,
        created_at: createdAt,
      })
      .select("id")
      .single();

    if (error || !data) {
      throw new Error(`Supabase lead insert failed: ${error?.message ?? "unknown"}`);
    }

    return { leadId: String(data.id), storageMode: "supabase" };
  }

  const store = await readLocalStore();
  const leadId = nanoid(12);
  store.leads.unshift({
    id: leadId,
    reportSlug: input.reportSlug ?? null,
    email: input.email.toLowerCase(),
    companyName: input.companyName?.trim() || null,
    role: input.role?.trim() || null,
    monthlySpendBand: input.monthlySpendBand ?? null,
    wantsMeterlineCall: input.wantsMeterlineCall,
    wantsPriceAlerts: input.wantsPriceAlerts,
    sourceIpHash,
    createdAt,
  });
  store.leads = store.leads.slice(0, 1000);
  await writeLocalStore(store);

  return { leadId, storageMode: "local" };
}

