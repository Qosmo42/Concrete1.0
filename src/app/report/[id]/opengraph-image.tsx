import { readFile } from "fs/promises";
import path from "path";
import { ImageResponse } from "next/og";
import { getPublicReportBySlug } from "@/lib/storage/repository";

export const runtime = "nodejs";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

async function loadOgFont(): Promise<ArrayBuffer | null> {
  try {
    const fontPath = path.join(
      process.cwd(),
      "node_modules",
      "next",
      "dist",
      "compiled",
      "@vercel",
      "og",
      "noto-sans-v27-latin-regular.ttf"
    );
    const buf = await readFile(fontPath);
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  } catch {
    return null;
  }
}

function fmt(amount: number): string {
  return `$${Math.round(amount).toLocaleString("en-US")}`;
}

export default async function OpenGraphImage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const report = await getPublicReportBySlug(id);

  const currentSpend = report ? fmt(report.results.totals.baselineMonthlyUsd) : "$—";
  const optimizedSpend = report
    ? fmt(report.results.totals.optimizedMonthlyUsd)
    : "$—";
  const monthlySavings = report
    ? fmt(report.results.totals.totalEngineeringSavingsUsd)
    : "$0";
  const annualSavings = report
    ? fmt(report.results.totals.annualEngineeringSavingsUsd)
    : "$0";
  const pct = report ? `${report.results.totals.savingsPercent.toFixed(1)}%` : "0%";
  const workloadCount = report ? report.workloads.length : 0;
  const fontData = await loadOgFont();

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "linear-gradient(135deg, #09090b 0%, #18181b 60%, #064e3b 100%)",
          color: "#ffffff",
          padding: "56px 64px",
          fontFamily: fontData ? "Noto Sans" : "sans-serif",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
            <div
              style={{
                width: "44px",
                height: "44px",
                borderRadius: "10px",
                background: "#10b981",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#09090b",
                fontWeight: 800,
                fontSize: "22px",
              }}
            >
              TP
            </div>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: "24px", fontWeight: 700 }}>TokenPilot</span>
              <span style={{ fontSize: "15px", color: "#a1a1aa" }}>
                LLM Cost Audit by Meterline
              </span>
            </div>
          </div>

          <div
            style={{
              padding: "8px 18px",
              borderRadius: "999px",
              border: "1px solid #10b981",
              background: "rgba(16, 185, 129, 0.14)",
              color: "#6ee7b7",
              fontSize: "18px",
              fontWeight: 600,
            }}
          >
            {workloadCount} Workload{workloadCount === 1 ? "" : "s"} Audited · Zero PII
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          <span style={{ fontSize: "22px", color: "#a1a1aa", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            Identified Annual Savings
          </span>
          <div style={{ display: "flex", alignItems: "baseline", gap: "24px" }}>
            <span style={{ fontSize: "96px", fontWeight: 800, color: "#34d399", lineHeight: 1 }}>
              {annualSavings}/yr
            </span>
            <span style={{ fontSize: "34px", fontWeight: 700, color: "#e4e4e7" }}>
              ({pct} cut)
            </span>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            gap: "32px",
            borderTop: "1px solid #27272a",
            paddingTop: "28px",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
            <span style={{ fontSize: "17px", color: "#a1a1aa" }}>Current Monthly Spend</span>
            <span style={{ fontSize: "34px", fontWeight: 700 }}>{currentSpend}/mo</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
            <span style={{ fontSize: "17px", color: "#a1a1aa" }}>Optimised Monthly Spend</span>
            <span style={{ fontSize: "34px", fontWeight: 700, color: "#6ee7b7" }}>
              {optimizedSpend}/mo
            </span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
            <span style={{ fontSize: "17px", color: "#a1a1aa" }}>Monthly Savings</span>
            <span style={{ fontSize: "34px", fontWeight: 700, color: "#34d399" }}>
              {monthlySavings}/mo
            </span>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      ...(fontData
        ? {
            fonts: [
              {
                name: "Noto Sans",
                data: fontData,
                style: "normal" as const,
                weight: 400 as const,
              },
            ],
          }
        : {}),
    }
  );
}

