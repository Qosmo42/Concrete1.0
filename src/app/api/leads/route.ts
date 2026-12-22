import { NextResponse } from "next/server";
import { calculatePortfolioOptimization } from "@/lib/cost-engine/calculator";
import { sendReportEmail } from "@/lib/email/resend";
import { LeadCaptureRequestSchema } from "@/lib/schemas/workload";
import {
  checkRateLimit,
  extractClientIp,
  hashIp,
} from "@/lib/security/rate-limit";
import {
  createPublicReport,
  getPublicReportBySlug,
  saveLeadRecord,
} from "@/lib/storage/repository";

const LEAD_RATE_LIMIT = 10;
const LEAD_RATE_WINDOW_MS = 10 * 60 * 1000;

export async function POST(request: Request) {
  const ip = extractClientIp(request.headers);
  const rateLimit = checkRateLimit(
    `leads:${ip}`,
    LEAD_RATE_LIMIT,
    LEAD_RATE_WINDOW_MS
  );

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        message: `Too many submissions from this IP. Please retry in ${rateLimit.retryAfterSeconds}s.`,
      },
      {
        status: 429,
        headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
      }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, message: "Invalid JSON body." },
      { status: 400 }
    );
  }

  const parsed = LeadCaptureRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        message: parsed.error.issues[0]?.message ?? "Invalid submission.",
      },
      { status: 400 }
    );
  }

  try {
    let reportSlug = parsed.data.reportSlug;
    let monthlySavingsUsd = 0;
    let annualSavingsUsd = 0;

    if (reportSlug) {
      const existing = await getPublicReportBySlug(reportSlug);
      if (existing) {
        monthlySavingsUsd = existing.results.totals.totalEngineeringSavingsUsd;
        annualSavingsUsd = existing.results.totals.annualEngineeringSavingsUsd;
      } else {
        reportSlug = undefined;
      }
    }

    if (!reportSlug && parsed.data.workloads && parsed.data.workloads.length > 0) {
      const calculated = calculatePortfolioOptimization(parsed.data.workloads);
      const created = await createPublicReport({
        workloads: parsed.data.workloads,
        results: calculated,
      });
      reportSlug = created.report.slug;
      monthlySavingsUsd = calculated.totals.totalEngineeringSavingsUsd;
      annualSavingsUsd = calculated.totals.annualEngineeringSavingsUsd;
    }

    const { leadId, storageMode } = await saveLeadRecord({
      input: {
        ...parsed.data,
        reportSlug,
      },
      sourceIpHash: hashIp(ip),
    });

    const baseUrl =
      process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, "") ||
      new URL(request.url).origin;

    const reportUrl = reportSlug ? `${baseUrl}/report/${reportSlug}` : baseUrl;

    const emailResult = await sendReportEmail({
      to: parsed.data.email,
      reportUrl,
      monthlySavingsUsd,
      annualSavingsUsd,
      wantsMeterlineCall: parsed.data.wantsMeterlineCall,
      wantsPriceAlerts: parsed.data.wantsPriceAlerts,
    });

    return NextResponse.json(
      {
        ok: true,
        leadId,
        reportSlug: reportSlug ?? null,
        reportUrl: reportSlug ? reportUrl : null,
        storageMode,
        emailSent: emailResult.sent,
        emailStatusNote: emailResult.sent
          ? "Report link emailed via Resend."
          : "Report saved. Email delivery skipped because RESEND_API_KEY is not configured.",
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        message:
          err instanceof Error ? err.message : "Failed to save your request.",
      },
      { status: 500 }
    );
  }
}

