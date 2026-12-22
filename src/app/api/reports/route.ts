import { NextResponse } from "next/server";
import { calculatePortfolioOptimization } from "@/lib/cost-engine/calculator";
import { CreateReportRequestSchema } from "@/lib/schemas/workload";
import { checkRateLimit, extractClientIp } from "@/lib/security/rate-limit";
import { createPublicReport } from "@/lib/storage/repository";

const REPORT_RATE_LIMIT = 30;
const REPORT_RATE_WINDOW_MS = 10 * 60 * 1000;

export async function POST(request: Request) {
  const ip = extractClientIp(request.headers);
  const rateLimit = checkRateLimit(
    `reports:${ip}`,
    REPORT_RATE_LIMIT,
    REPORT_RATE_WINDOW_MS
  );

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        message: `Rate limit exceeded. Try again in ${rateLimit.retryAfterSeconds}s.`,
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

  const parsed = CreateReportRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        message: parsed.error.issues[0]?.message ?? "Invalid report payload.",
      },
      { status: 400 }
    );
  }

  try {
    const results = calculatePortfolioOptimization(parsed.data.workloads);
    const { report, storageMode } = await createPublicReport({
      title: parsed.data.title,
      workloads: parsed.data.workloads,
      results,
    });

    const baseUrl =
      process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, "") ||
      new URL(request.url).origin;

    return NextResponse.json(
      {
        ok: true,
        slug: report.slug,
        url: `${baseUrl}/report/${report.slug}`,
        storageMode,
        report,
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        message:
          err instanceof Error ? err.message : "Could not save public report.",
      },
      { status: 500 }
    );
  }
}

