import { NextResponse } from "next/server";
import { getPublicReportBySlug, sanitizePublicReport } from "@/lib/storage/repository";

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const report = await getPublicReportBySlug(slug);

  if (!report) {
    return NextResponse.json(
      { ok: false, message: "Report not found." },
      { status: 404 }
    );
  }

  return NextResponse.json({
    ok: true,
    report: sanitizePublicReport(
      report as typeof report & Record<string, unknown>
    ),
  });
}

