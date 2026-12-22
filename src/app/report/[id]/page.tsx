import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { getPublicReportBySlug } from "@/lib/storage/repository";
import { Navbar } from "@/components/navbar";
import { ResultsDashboard } from "@/components/results-dashboard";
import { Badge } from "@/components/ui/primitives";
import { formatUsd } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const report = await getPublicReportBySlug(id);

  if (!report) {
    return {
      title: "Report Not Found",
    };
  }

  const monthly = formatUsd(report.results.totals.totalEngineeringSavingsUsd);
  const annual = formatUsd(report.results.totals.annualEngineeringSavingsUsd);
  const pct = report.results.totals.savingsPercent.toFixed(1);

  const title = `Save ${monthly}/mo (${annual}/yr) — LLM Cost Audit`;
  const description = `TokenPilot audited ${report.workloads.length} LLM workload(s) and found ${pct}% potential monthly savings (${annual}/year) across downgrade, routing, caching, and batch pricing.`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "article",
      images: [`/report/${report.slug}/opengraph-image`],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [`/report/${report.slug}/opengraph-image`],
    },
  };
}

export default async function PublicReportPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const report = await getPublicReportBySlug(id);

  if (!report) {
    notFound();
  }

  return (
    <div className="min-h-screen bg-zinc-50">
      <Navbar />
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="mb-8 flex flex-col justify-between gap-4 border-b border-zinc-200 pb-6 sm:flex-row sm:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="emerald">Public Audit Report</Badge>
              <Badge variant="neutral">
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                Zero PII · Email &amp; Company Stripped
              </Badge>
            </div>
            <h1 className="mt-3 text-2xl font-bold tracking-tight text-zinc-950 sm:text-3xl">
              {report.title}
            </h1>
            <p className="mt-1 text-xs text-zinc-500">
              Report ID: <span className="font-mono-code">{report.slug}</span> ·
              Generated {new Date(report.createdAt).toLocaleDateString("en-US", {
                year: "numeric",
                month: "short",
                day: "numeric",
              })}
            </p>
          </div>

          <Link
            href="/#optimizer"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-zinc-950 px-4 text-sm font-medium text-white transition-colors hover:bg-zinc-800"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Run Your Own Audit
          </Link>
        </div>

        <ResultsDashboard
          results={report.results}
          workloads={report.workloads}
          isPublicReportView
          existingReportSlug={report.slug}
        />
      </main>
    </div>
  );
}

