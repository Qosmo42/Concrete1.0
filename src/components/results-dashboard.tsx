"use client";

import { useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
  Legend,
} from "recharts";
import {
  ArrowRight,
  Bell,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Info,
  Loader2,
  Mail,
  PhoneCall,
  Share2,
  ShieldCheck,
  TrendingDown,
} from "lucide-react";
import type { PortfolioAuditResult } from "@/lib/cost-engine/calculator";
import type { SpendBand, WorkloadLine } from "@/lib/schemas/workload";
import { Badge, Button, Card, Input, Select } from "@/components/ui/primitives";
import { formatUsd } from "@/lib/utils";

interface ResultsDashboardProps {
  results: PortfolioAuditResult;
  workloads: WorkloadLine[];
  isPublicReportView?: boolean;
  existingReportSlug?: string | null;
  onReportCreated?: (slug: string, url: string) => void;
}

export function ResultsDashboard({
  results,
  workloads,
  isPublicReportView = false,
  existingReportSlug = null,
  onReportCreated,
}: ResultsDashboardProps) {
  const { totals, lines, assumptions } = results;

  const [expandedOptions, setExpandedOptions] = useState<Record<string, boolean>>(
    () => (lines[0] ? { [lines[0].workloadId]: true } : {})
  );
  const [showAssumptions, setShowAssumptions] = useState(false);

  // Share & Lead capture states (used only on interactive calculator page)
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [shareSlug, setShareSlug] = useState<string | null>(existingReportSlug);
  const [sharingLoading, setSharingLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  const [email, setEmail] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [role, setRole] = useState("");
  const [spendBand, setSpendBand] = useState<SpendBand>("500_to_2500");
  const [wantsMeterlineCall, setWantsMeterlineCall] = useState(
    totals.totalEngineeringSavingsUsd > 1000
  );
  const [wantsPriceAlerts, setWantsPriceAlerts] = useState(
    totals.totalEngineeringSavingsUsd < 50
  );
  const [leadLoading, setLeadLoading] = useState(false);
  const [leadError, setLeadError] = useState<string | null>(null);
  const [leadSuccess, setLeadSuccess] = useState<{
    reportUrl: string | null;
    emailStatusNote: string;
  } | null>(null);

  const isHighSavings = totals.totalEngineeringSavingsUsd > 1000;
  const isLowSavings = totals.totalEngineeringSavingsUsd < 50;

  const leverChartData = [
    {
      name: "Downgrade",
      savings: Number(totals.downgradeSavingsUsd.toFixed(2)),
      color: "#059669",
    },
    {
      name: "Routing",
      savings: Number(totals.routingSavingsUsd.toFixed(2)),
      color: "#10b981",
    },
    {
      name: "Caching",
      savings: Number(totals.cachingSavingsUsd.toFixed(2)),
      color: "#0d9488",
    },
    {
      name: "Batch API",
      savings: Number(totals.batchSavingsUsd.toFixed(2)),
      color: "#0284c7",
    },
    {
      name: "Meterline 20%",
      savings: Number(totals.meterlineSavingsUsd.toFixed(2)),
      color: "#18181b",
    },
  ];

  const workloadChartData = lines.map((line) => ({
    name:
      line.workloadName.length > 18
        ? `${line.workloadName.slice(0, 16)}…`
        : line.workloadName,
    Current: Number(line.baselineMonthlyUsd.toFixed(2)),
    Optimized: Number(line.optimizedMonthlyUsd.toFixed(2)),
    "With Meterline": Number(line.afterMeterlineMonthlyUsd.toFixed(2)),
  }));

  async function handleGenerateShareLink() {
    setSharingLoading(true);
    setLeadError(null);
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workloads }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        slug?: string;
        url?: string;
        message?: string;
      };
      if (!res.ok || !data.ok || !data.slug || !data.url) {
        setLeadError(data.message || "Could not create shareable report.");
        return;
      }
      setShareSlug(data.slug);
      setShareUrl(data.url);
      onReportCreated?.(data.slug, data.url);
    } catch {
      setLeadError("Network error while creating shareable report.");
    } finally {
      setSharingLoading(false);
    }
  }

  async function handleLeadSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLeadLoading(true);
    setLeadError(null);
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          companyName,
          role,
          monthlySpendBand: spendBand,
          wantsMeterlineCall,
          wantsPriceAlerts,
          reportSlug: shareSlug ?? undefined,
          workloads: shareSlug ? undefined : workloads,
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        reportSlug?: string | null;
        reportUrl?: string | null;
        emailStatusNote?: string;
        message?: string;
      };
      if (!res.ok || !data.ok) {
        setLeadError(data.message || "Could not save your report.");
        return;
      }
      if (data.reportSlug && data.reportUrl) {
        setShareSlug(data.reportSlug);
        setShareUrl(data.reportUrl);
        onReportCreated?.(data.reportSlug, data.reportUrl);
      }
      setLeadSuccess({
        reportUrl: data.reportUrl ?? null,
        emailStatusNote:
          data.emailStatusNote ?? "Report saved successfully.",
      });
    } catch {
      setLeadError("Network error saving your report.");
    } finally {
      setLeadLoading(false);
    }
  }

  async function handleCopyUrl(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  }

  return (
    <section aria-label="Optimization results" className="space-y-6">
      {/* Headline KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">
            Current monthly spend
          </p>
          <p
            data-testid="kpi-current-spend"
            className="mt-2 text-3xl font-bold tracking-tight text-zinc-950 tabular-nums"
          >
            {formatUsd(totals.baselineMonthlyUsd)}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            {formatUsd(totals.baselineMonthlyUsd * 12)}/yr at list pricing
          </p>
        </Card>

        <Card className="p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">
            Optimised monthly spend
          </p>
          <p
            data-testid="kpi-optimized-spend"
            className="mt-2 text-3xl font-bold tracking-tight text-emerald-700 tabular-nums"
          >
            {formatUsd(totals.optimizedMonthlyUsd)}
          </p>
          <p className="mt-1 text-xs text-zinc-600 tabular-nums">
            Or <strong>{formatUsd(totals.afterMeterlineMonthlyUsd)}</strong>/mo
            with Meterline 20%
          </p>
        </Card>

        <Card className="border-emerald-200 bg-emerald-50/50 p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-emerald-800">
            Monthly savings
          </p>
          <p
            data-testid="kpi-monthly-savings"
            className="mt-2 text-3xl font-bold tracking-tight text-emerald-700 tabular-nums"
          >
            {formatUsd(totals.totalEngineeringSavingsUsd)}
          </p>
          <p className="mt-1 text-xs font-medium text-emerald-800 tabular-nums">
            {totals.savingsPercent.toFixed(1)}% self-serve ·{" "}
            {totals.savingsWithMeterlinePercent.toFixed(1)}% w/ Meterline
          </p>
        </Card>

        <Card className="bg-zinc-950 p-5 text-white">
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
            Annual savings
          </p>
          <p
            data-testid="kpi-annual-savings"
            className="mt-2 text-3xl font-bold tracking-tight text-emerald-400 tabular-nums"
          >
            {formatUsd(totals.annualEngineeringSavingsUsd)}
          </p>
          <p className="mt-1 text-xs text-zinc-300 tabular-nums">
            {formatUsd(totals.annualWithMeterlineSavingsUsd)}/yr with Meterline
            committed capacity
          </p>
        </Card>
      </div>

      {/* Conditional High-Savings vs Already-Efficient Banner */}
      {isHighSavings && (
        <Card className="border-emerald-300 bg-gradient-to-r from-zinc-950 via-zinc-900 to-emerald-950 p-6 text-white">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
            <div className="space-y-1.5">
              <Badge variant="emerald" className="bg-emerald-500/20 text-emerald-300 border-emerald-500/30">
                High-Impact Savings Opportunity
              </Badge>
              <h3 className="text-xl font-semibold">
                Capture an extra {formatUsd(totals.meterlineSavingsUsd)}/mo with
                Meterline Committed Capacity
              </h3>
              <p className="max-w-2xl text-sm text-zinc-300">
                Your stack wastes over $1,000/month at list rates. Meterline adds a
                flat <strong>20% committed-use discount</strong> on top of your
                optimised spend and automates the 35% routine-query routing in one
                drop-in gateway—pushing annual savings to{" "}
                <strong className="text-emerald-300">
                  {formatUsd(totals.annualWithMeterlineSavingsUsd)}/year
                </strong>
                .
              </p>
            </div>
            {!isPublicReportView && (
              <a
                href="#save-share-card"
                onClick={() => setWantsMeterlineCall(true)}
                className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-emerald-400"
              >
                <PhoneCall className="h-4 w-4" aria-hidden="true" />
                Book Meterline Call
              </a>
            )}
          </div>
        </Card>
      )}

      {isLowSavings && (
        <Card className="border-sky-200 bg-sky-50/70 p-5">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <ShieldCheck
                className="mt-0.5 h-5 w-5 shrink-0 text-sky-700"
                aria-hidden="true"
              />
              <div>
                <h3 className="text-sm font-semibold text-zinc-950">
                  Your stack is already lean ({formatUsd(totals.totalEngineeringSavingsUsd)}/mo potential savings)
                </h3>
                <p className="mt-1 text-sm text-zinc-700">
                  We won&apos;t invent fake savings. Your current models and
                  caching/batch setup are already close to the efficient frontier.
                  Want us to watch provider price drops for your models?
                </p>
              </div>
            </div>
            {!isPublicReportView && (
              <a
                href="#save-share-card"
                onClick={() => setWantsPriceAlerts(true)}
                className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-sky-300 bg-white px-4 text-xs font-semibold text-sky-900 hover:bg-sky-100"
              >
                <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                Notify me when prices drop
              </a>
            )}
          </div>
        </Card>
      )}

      {/* Charts Row */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5 sm:p-6">
          <div className="mb-4">
            <h3 className="text-base font-semibold text-zinc-950">
              Monthly savings by optimization lever
            </h3>
            <p className="text-xs text-zinc-500">
              Sequential waterfall prevents double-counting across levers
            </p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={leverChartData}
                margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 12, fill: "#52525b" }}
                  axisLine={{ stroke: "#e4e4e7" }}
                />
                <YAxis
                  tick={{ fontSize: 12, fill: "#52525b" }}
                  tickFormatter={(v: number) => `$${v}`}
                  axisLine={{ stroke: "#e4e4e7" }}
                />
                <Tooltip
                  formatter={(value: number | string) => [
                    formatUsd(Number(value)),
                    "Monthly savings",
                  ]}
                  contentStyle={{
                    borderRadius: "10px",
                    border: "1px solid #e4e4e7",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="savings" radius={[6, 6, 0, 0]}>
                  {leverChartData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5 sm:p-6">
          <div className="mb-4">
            <h3 className="text-base font-semibold text-zinc-950">
              Current vs. optimised spend per workload
            </h3>
            <p className="text-xs text-zinc-500">
              Monthly USD cost before and after engineering levers + Meterline
            </p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={workloadChartData}
                margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 12, fill: "#52525b" }}
                  axisLine={{ stroke: "#e4e4e7" }}
                />
                <YAxis
                  tick={{ fontSize: 12, fill: "#52525b" }}
                  tickFormatter={(v: number) => `$${v}`}
                  axisLine={{ stroke: "#e4e4e7" }}
                />
                <Tooltip
                  formatter={(value: number | string) => formatUsd(Number(value))}
                  contentStyle={{
                    borderRadius: "10px",
                    border: "1px solid #e4e4e7",
                    fontSize: "12px",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
                <Bar dataKey="Current" fill="#a1a1aa" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Optimized" fill="#059669" radius={[4, 4, 0, 0]} />
                <Bar
                  dataKey="With Meterline"
                  fill="#18181b"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Per-Line Breakdown & Top 3 Model Comparisons */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold text-zinc-950">
            Per-workload breakdown &amp; top 3 model options
          </h3>
          <span className="text-xs text-zinc-500">
            Click any line to inspect trade-offs
          </span>
        </div>

        {lines.map((line) => {
          const isExpanded = Boolean(expandedOptions[line.workloadId]);
          const changedModel = line.currentModelId !== line.recommendedModelId;

          return (
            <Card key={line.workloadId} className="overflow-hidden">
              <div className="p-5 sm:p-6">
                <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-base font-semibold text-zinc-950">
                        {line.workloadName}
                      </h4>
                      <Badge variant="neutral">
                        {line.currentProviderName} · {line.currentModelName}
                      </Badge>
                      {changedModel && (
                        <>
                          <ArrowRight
                            className="h-3.5 w-3.5 text-zinc-400"
                            aria-hidden="true"
                          />
                          <Badge variant="emerald">
                            {line.recommendedProviderName} ·{" "}
                            {line.recommendedModelName}
                          </Badge>
                        </>
                      )}
                    </div>
                    <p className="text-sm text-zinc-600">{line.reason}</p>
                  </div>

                  <div className="flex shrink-0 items-center gap-6 border-t border-zinc-100 pt-3 lg:border-t-0 lg:pt-0">
                    <div>
                      <p className="text-xs text-zinc-500">Current</p>
                      <p className="text-base font-semibold text-zinc-900 tabular-nums">
                        {formatUsd(line.baselineMonthlyUsd)}/mo
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-zinc-500">Optimised</p>
                      <p className="text-base font-semibold text-emerald-700 tabular-nums">
                        {formatUsd(line.optimizedMonthlyUsd)}/mo
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-zinc-500">Saved</p>
                      <p className="inline-flex items-center gap-1 text-base font-bold text-emerald-700 tabular-nums">
                        <TrendingDown className="h-4 w-4" aria-hidden="true" />
                        {formatUsd(line.totalEngineeringSavingsUsd)}/mo (
                        {line.savingsPercent}%)
                      </p>
                    </div>
                  </div>
                </div>

                {/* Lever pills */}
                <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-md bg-zinc-100 px-2.5 py-1 text-zinc-700 tabular-nums">
                    Downgrade: <strong>{formatUsd(line.downgradeSavingsUsd)}</strong>
                  </span>
                  <span className="rounded-md bg-zinc-100 px-2.5 py-1 text-zinc-700 tabular-nums">
                    Routing:{" "}
                    <strong>{formatUsd(line.routingSavingsUsd)}</strong>
                    {line.routingTargetModelName
                      ? ` (35% → ${line.routingTargetModelName})`
                      : ""}
                  </span>
                  <span className="rounded-md bg-zinc-100 px-2.5 py-1 text-zinc-700 tabular-nums">
                    Caching: <strong>{formatUsd(line.cachingSavingsUsd)}</strong>
                  </span>
                  <span className="rounded-md bg-zinc-100 px-2.5 py-1 text-zinc-700 tabular-nums">
                    Batch API: <strong>{formatUsd(line.batchSavingsUsd)}</strong>
                  </span>
                  <span className="rounded-md bg-emerald-50 px-2.5 py-1 text-emerald-800 tabular-nums">
                    + Meterline 20%:{" "}
                    <strong>{formatUsd(line.meterlineSavingsUsd)}</strong>
                  </span>

                  <button
                    type="button"
                    onClick={() =>
                      setExpandedOptions((prev) => ({
                        ...prev,
                        [line.workloadId]: !isExpanded,
                      }))
                    }
                    className="ml-auto inline-flex items-center gap-1 font-medium text-zinc-700 hover:text-zinc-950 cursor-pointer"
                  >
                    {isExpanded ? "Hide" : "Compare"} top 3 models
                    {isExpanded ? (
                      <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                </div>

                {line.notes.length > 0 && (
                  <div className="mt-3 space-y-1 text-xs text-amber-800">
                    {line.notes.map((n, idx) => (
                      <p key={idx}>Note: {n}</p>
                    ))}
                  </div>
                )}
              </div>

              {isExpanded && (
                <div className="border-t border-zinc-200 bg-zinc-50/70 px-5 py-4 sm:px-6">
                  <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-zinc-500">
                    Top 3 Eligible Models for This Task
                  </p>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-zinc-200 text-zinc-500">
                          <th className="pb-2 pr-4 font-medium">Model</th>
                          <th className="pb-2 pr-4 font-medium">Tier</th>
                          <th className="pb-2 pr-4 font-medium">
                            Price / 1M (In / Out)
                          </th>
                          <th className="pb-2 pr-4 font-medium">
                            Monthly List Cost
                          </th>
                          <th className="pb-2 font-medium">Honest Trade-off</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-200/70">
                        {line.topThreeOptions.map((opt) => (
                          <tr key={opt.modelId}>
                            <td className="py-2.5 pr-4 font-medium text-zinc-950">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span>
                                  {opt.providerName} · {opt.modelName}
                                </span>
                                {opt.isRecommended && (
                                  <Badge variant="emerald">Recommended</Badge>
                                )}
                                {opt.isCurrent && (
                                  <Badge variant="neutral">Current</Badge>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 pr-4 capitalize text-zinc-700">
                              {opt.qualityTierForTask}
                            </td>
                            <td className="py-2.5 pr-4 tabular-nums text-zinc-700">
                              ${opt.inputPer1M.toFixed(2)} / $
                              {opt.outputPer1M.toFixed(2)}
                            </td>
                            <td className="py-2.5 pr-4 font-semibold tabular-nums text-zinc-950">
                              {formatUsd(opt.monthlyCostUncachedUsd)}
                            </td>
                            <td className="py-2.5 text-zinc-600">
                              {opt.tradeoffNote}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </Card>
          );
        })}
      </div>

      {/* Assumptions & Waterfall Methodology */}
      <Card className="p-5">
        <button
          type="button"
          onClick={() => setShowAssumptions((v) => !v)}
          className="flex w-full items-center justify-between text-left cursor-pointer"
        >
          <span className="flex items-center gap-2 text-sm font-semibold text-zinc-900">
            <Info className="h-4 w-4 text-zinc-500" aria-hidden="true" />
            Calculation Methodology &amp; Anti-Double-Counting Assumptions
          </span>
          {showAssumptions ? (
            <ChevronUp className="h-4 w-4 text-zinc-500" />
          ) : (
            <ChevronDown className="h-4 w-4 text-zinc-500" />
          )}
        </button>
        {showAssumptions && (
          <ul className="mt-3 space-y-1.5 border-t border-zinc-100 pt-3 text-xs leading-relaxed text-zinc-600">
            {assumptions.map((a, idx) => (
              <li key={idx}>• {a}</li>
            ))}
          </ul>
        )}
      </Card>

      {/* Post-results Save, Share & Lead Capture (only on interactive workspace) */}
      {!isPublicReportView && (
        <Card id="save-share-card" className="border-zinc-300 p-6">
          <div className="grid gap-8 lg:grid-cols-2">
            {/* Instant Public Share */}
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <Share2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                <h3 className="text-base font-semibold text-zinc-950">
                  Share this audit with your team
                </h3>
              </div>
              <p className="text-sm text-zinc-600">
                Create a unique public URL with a dynamically generated Open Graph
                savings card. Email and company names are{" "}
                <strong>never exposed</strong> on public links.
              </p>

              {!shareUrl ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleGenerateShareLink}
                  disabled={sharingLoading}
                >
                  {sharingLoading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Generating report link...
                    </>
                  ) : (
                    <>
                      <Share2 className="h-4 w-4" aria-hidden="true" />
                      Generate Public Report URL
                    </>
                  )}
                </Button>
              ) : (
                <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
                  <p className="text-xs font-semibold text-emerald-900">
                    Public report ready (zero PII exposed)
                  </p>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Input readOnly value={shareUrl} className="bg-white text-xs" />
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={() => handleCopyUrl(shareUrl)}
                      className="shrink-0"
                    >
                      {copied ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy Link
                        </>
                      )}
                    </Button>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <a
                      href={shareUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-emerald-800 hover:underline"
                    >
                      Open public report
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    <a
                      href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(
                        `Just audited our LLM API stack on TokenPilot — found ${formatUsd(
                          totals.annualEngineeringSavingsUsd
                        )}/yr in savings:`
                      )}&url=${encodeURIComponent(shareUrl)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="font-medium text-zinc-700 hover:underline"
                    >
                      Share on X
                    </a>
                  </div>
                </div>
              )}
            </div>

            {/* Email Capture & Meterline / Price-Alert Opt-in */}
            <div className="border-t border-zinc-200 pt-6 lg:border-t-0 lg:border-l lg:pl-8 lg:pt-0">
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-zinc-700" aria-hidden="true" />
                <h3 className="text-base font-semibold text-zinc-950">
                  {isLowSavings
                    ? "Get price-drop alerts & save report"
                    : "Email this report & unlock Meterline 20%"}
                </h3>
              </div>
              <p className="mt-1 text-sm text-zinc-600">
                Receive your permanent report link by email. Optional details help
                Meterline tailor committed-capacity pricing.
              </p>

              {leadSuccess ? (
                <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                  <p className="font-semibold">Saved successfully</p>
                  <p className="mt-1 text-xs text-emerald-800">
                    {leadSuccess.emailStatusNote}
                  </p>
                  {leadSuccess.reportUrl && (
                    <a
                      href={leadSuccess.reportUrl}
                      className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-emerald-900 underline"
                    >
                      View saved report <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              ) : (
                <form onSubmit={handleLeadSubmit} className="mt-4 space-y-3">
                  <div>
                    <label
                      htmlFor="lead-email"
                      className="mb-1 block text-xs font-medium text-zinc-700"
                    >
                      Email address *
                    </label>
                    <Input
                      id="lead-email"
                      type="email"
                      required
                      placeholder="you@company.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="lead-company"
                        className="mb-1 block text-xs font-medium text-zinc-700"
                      >
                        Company (optional)
                      </label>
                      <Input
                        id="lead-company"
                        placeholder="Acme AI"
                        value={companyName}
                        onChange={(e) => setCompanyName(e.target.value)}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="lead-role"
                        className="mb-1 block text-xs font-medium text-zinc-700"
                      >
                        Role (optional)
                      </label>
                      <Input
                        id="lead-role"
                        placeholder="CTO / Staff Engineer"
                        value={role}
                        onChange={(e) => setRole(e.target.value)}
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="lead-spend"
                      className="mb-1 block text-xs font-medium text-zinc-700"
                    >
                      Monthly LLM spend band (optional)
                    </label>
                    <Select
                      id="lead-spend"
                      value={spendBand}
                      onChange={(e) => setSpendBand(e.target.value as SpendBand)}
                    >
                      <option value="under_500">Under $500 / mo</option>
                      <option value="500_to_2500">$500 – $2,500 / mo</option>
                      <option value="2500_to_10000">$2,500 – $10,000 / mo</option>
                      <option value="10000_to_50000">
                        $10,000 – $50,000 / mo
                      </option>
                      <option value="over_50000">Over $50,000 / mo</option>
                    </Select>
                  </div>

                  <div className="space-y-2 pt-1 text-xs text-zinc-700">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={wantsMeterlineCall}
                        onChange={(e) => setWantsMeterlineCall(e.target.checked)}
                        className="h-4 w-4 rounded border-zinc-300 text-emerald-600 focus:ring-emerald-600"
                      />
                      <span>
                        Request a 15-min Meterline call for 20% committed capacity
                      </span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={wantsPriceAlerts}
                        onChange={(e) => setWantsPriceAlerts(e.target.checked)}
                        className="h-4 w-4 rounded border-zinc-300 text-emerald-600 focus:ring-emerald-600"
                      />
                      <span>
                        Tell me when providers drop prices for my stack
                      </span>
                    </label>
                  </div>

                  {leadError && (
                    <p role="alert" className="text-xs font-medium text-rose-600">
                      {leadError}
                    </p>
                  )}

                  <Button
                    type="submit"
                    variant="primary"
                    className="w-full"
                    disabled={leadLoading}
                  >
                    {leadLoading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Saving report...
                      </>
                    ) : (
                      "Email My Report & Save Link"
                    )}
                  </Button>
                </form>
              )}
            </div>
          </div>
        </Card>
      )}
    </section>
  );
}

