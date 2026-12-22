// Pure ECharts option builders. They only select, filter and style values from the
// validated JSON; no financial quantity is recalculated here.
import type { EChartsCoreOption } from "echarts/core";
import type { ChartTokens } from "./theme";
import type { Num } from "../types/dashboard";

export interface LineSpec {
  name: string;
  data: Num[];
  color: string;
  dashed?: boolean;
  width?: number;
}

const fmtPct = (v: unknown, d = 2) => (typeof v === "number" && Number.isFinite(v) ? `${v.toFixed(d)}%` : "–");

function base(t: ChartTokens): EChartsCoreOption {
  return {
    animation: false,
    backgroundColor: "transparent",
    textStyle: { fontFamily: "Inter Variable, system-ui, sans-serif", color: t.muted, fontSize: 11 },
    grid: { left: 52, right: 16, top: 58, bottom: 32, containLabel: false },
  };
}

function axisTime(t: ChartTokens, dates: string[]) {
  return {
    type: "category", data: dates, boundaryGap: false,
    axisLine: { lineStyle: { color: t.axis } }, axisTick: { show: false },
    axisLabel: { color: t.muted, hideOverlap: true, formatter: (v: string) => v.slice(0, 7) },
  };
}

function axisValue(t: ChartTokens, name: string, min?: number) {
  return {
    type: "value", name, nameGap: 16, nameTextStyle: { color: t.muted, align: "left", padding: [0, 0, 0, -40] }, min,
    splitLine: { lineStyle: { color: t.grid, width: 1 } },
    axisLabel: { color: t.muted, formatter: (v: number) => `${v}%` },
  };
}

function legend(t: ChartTokens) {
  return { top: 0, left: 0, icon: "roundRect", itemWidth: 12, itemHeight: 3, textStyle: { color: t.ink, fontSize: 11 } };
}

function axisTooltip(t: ChartTokens, digits = 2) {
  return {
    trigger: "axis", axisPointer: { type: "line", lineStyle: { color: t.axis } },
    backgroundColor: t.surface, borderColor: t.axis, textStyle: { color: t.ink, fontSize: 12 },
    valueFormatter: (v: unknown) => fmtPct(v, digits),
  };
}

/** Multi-line time series in percent units on ONE axis. */
export function lineChartOption(t: ChartTokens, dates: string[], lines: LineSpec[], yName: string,
  opts: { min?: number; markAreas?: { name: string; start: string; end: string }[] } = {}): EChartsCoreOption {
  return {
    ...base(t),
    legend: legend(t),
    tooltip: axisTooltip(t),
    xAxis: axisTime(t, dates),
    yAxis: axisValue(t, yName, opts.min),
    series: lines.map((l, i) => ({
      type: "line", name: l.name, data: l.data, showSymbol: false, connectNulls: false, color: l.color,
      lineStyle: { width: l.width ?? 1.5, type: l.dashed ? "dashed" : "solid" },
      emphasis: { focus: "series" },
      ...(i === 0 && opts.markAreas?.length
        ? {
            markArea: {
              silent: true, itemStyle: { color: t.mode === "light" ? "rgba(0,0,0,0.045)" : "rgba(255,255,255,0.06)" },
              label: { color: t.muted, fontSize: 10, position: "insideTop" },
              data: opts.markAreas.map((a) => [{ name: a.name, xAxis: a.start }, { xAxis: a.end }]),
            },
          }
        : {}),
    })),
  };
}

/** Daily returns (bars) against -VaR thresholds (lines), with breaches marked. */
export function varChartOption(t: ChartTokens, dates: string[], returns: Num[], thresholds: LineSpec[],
  breachDates: string[], breachLabel: string): EChartsCoreOption {
  const inRange = new Set(dates);
  const breaches = breachDates.filter((d) => inRange.has(d)).map((d) => [d, returns[dates.indexOf(d)]]);
  return {
    ...base(t),
    legend: legend(t),
    tooltip: axisTooltip(t),
    xAxis: axisTime(t, dates),
    yAxis: axisValue(t, "Return / −VaR"),
    series: [
      { type: "bar", name: "Daily return", data: returns, color: t.neutral, barMaxWidth: 3, large: true },
      ...thresholds.map((l) => ({
        type: "line", name: l.name, data: l.data.map((v) => (v === null ? null : -v)), showSymbol: false,
        color: l.color, lineStyle: { width: 1.5, type: l.dashed ? "dashed" : "solid" },
      })),
      {
        type: "scatter", name: breachLabel, data: breaches, symbol: "triangle", symbolRotate: 180, symbolSize: 9,
        color: t.critical, itemStyle: { borderColor: t.surface, borderWidth: 1 }, z: 5,
      },
    ],
  };
}

/** Breach timeline: one row per model, a mark on each breach date. */
export function breachTimelineOption(t: ChartTokens, dates: string[], rows: { name: string; dates: string[]; color: string }[]): EChartsCoreOption {
  const inRange = new Set(dates);
  return {
    ...base(t),
    grid: { left: 110, right: 16, top: 12, bottom: 32 },
    tooltip: {
      trigger: "item", backgroundColor: t.surface, borderColor: t.axis, textStyle: { color: t.ink, fontSize: 12 },
      formatter: (p: { value: [string, string] }) => `${p.value[1]}<br/>Breach on ${p.value[0]}`,
    },
    xAxis: axisTime(t, dates),
    yAxis: { type: "category", data: rows.map((r) => r.name), inverse: true, axisLine: { show: false },
      axisTick: { show: false }, axisLabel: { color: t.ink }, splitLine: { show: true, lineStyle: { color: t.grid } } },
    series: rows.map((r) => ({
      type: "scatter", name: r.name, symbol: "rect", symbolSize: [3, 14], color: r.color,
      data: r.dates.filter((d) => inRange.has(d)).map((d) => [d, r.name]),
    })),
  };
}

/** Stock counts per risk tier (ordinal colours). */
export function tierBarOption(t: ChartTokens, tiers: { tier: number; label: string; count: number }[]): EChartsCoreOption {
  return {
    ...base(t),
    grid: { left: 112, right: 32, top: 8, bottom: 24 },
    tooltip: { trigger: "item", backgroundColor: t.surface, borderColor: t.axis, textStyle: { color: t.ink },
      formatter: (p: { name: string; value: number }) => `${p.name}: ${p.value} stocks` },
    xAxis: { type: "value", splitLine: { lineStyle: { color: t.grid } }, axisLabel: { color: t.muted }, minInterval: 1 },
    yAxis: { type: "category", inverse: true, data: tiers.map((x) => `Tier ${x.tier} · ${x.label}`),
      axisLabel: { color: t.ink }, axisLine: { lineStyle: { color: t.axis } }, axisTick: { show: false } },
    series: [{
      type: "bar", barWidth: 14, label: { show: true, position: "right", color: t.ink },
      data: tiers.map((x) => ({ value: x.count, itemStyle: { color: t.tiers[x.tier - 1], borderRadius: [0, 4, 4, 0] } })),
    }],
  };
}

export interface ScatterPoint { stock: string; x: number; y: number; tier: number; tierLabel: string }

/** Stock-level risk/return map, coloured by risk tier. Values are decimals shown as %. */
export function peerScatterOption(t: ChartTokens, pts: ScatterPoint[], highlight: string | null): EChartsCoreOption {
  const tiers = [1, 2, 3, 4];
  return {
    ...base(t),
    grid: { left: 56, right: 16, top: 58, bottom: 40 },
    legend: { ...legend(t), itemWidth: 10, itemHeight: 10, icon: "circle" },
    tooltip: {
      trigger: "item", backgroundColor: t.surface, borderColor: t.axis, textStyle: { color: t.ink, fontSize: 12 },
      formatter: (p: { data: { stock: string; value: [number, number]; tierLabel: string } }) =>
        `<b>${p.data.stock}</b><br/>${p.data.tierLabel}<br/>Volatility ${(p.data.value[0] * 100).toFixed(1)}%<br/>` +
        `Return ${(p.data.value[1] * 100).toFixed(1)}%`,
    },
    xAxis: { type: "value", name: "Annualised volatility", nameLocation: "middle", nameGap: 26,
      nameTextStyle: { color: t.muted }, splitLine: { lineStyle: { color: t.grid } },
      axisLabel: { color: t.muted, formatter: (v: number) => `${Math.round(v * 100)}%` } },
    yAxis: { type: "value", name: "Annualised return", nameGap: 16, nameTextStyle: { color: t.muted, align: "left", padding: [0, 0, 0, -44] },
      splitLine: { lineStyle: { color: t.grid } }, axisLabel: { color: t.muted, formatter: (v: number) => `${Math.round(v * 100)}%` } },
    series: tiers.map((tier) => ({
      type: "scatter", name: `Tier ${tier}`, color: t.tiers[tier - 1], symbolSize: 10,
      itemStyle: { borderColor: t.surface, borderWidth: 2 },
      data: pts.filter((p) => p.tier === tier).map((p) => ({
        value: [p.x, p.y], stock: p.stock, tierLabel: p.tierLabel,
        ...(highlight === p.stock ? { symbolSize: 16, itemStyle: { borderColor: t.ink, borderWidth: 2 } } : {}),
      })),
    })),
  };
}

/** Count matrix heatmap (sequential single hue), with every cell labelled. */
export function heatmapOption(t: ChartTokens, xLabels: string[], yLabels: string[], counts: number[][],
  xName: string, yName: string): EChartsCoreOption {
  const cells: [number, number, number][] = [];
  counts.forEach((row, i) => row.forEach((c, j) => cells.push([j, i, c])));
  const max = Math.max(1, ...cells.map((d) => d[2]));
  // Label ink follows the cell's position on the ramp so every count stays legible.
  const strong = (c: number) => c / max > 0.55;
  const onStrong = t.mode === "light" ? "#ffffff" : "#0b0b0b";
  const data = cells.map((v) => ({ value: v, label: { color: strong(v[2]) ? onStrong : t.ink } }));
  return {
    ...base(t),
    grid: { left: 170, right: 16, top: yName ? 30 : 12, bottom: 44 },
    tooltip: { trigger: "item", backgroundColor: t.surface, borderColor: t.axis, textStyle: { color: t.ink },
      formatter: (p: { value: [number, number, number] }) =>
        `${yLabels[p.value[1]]} → ${xLabels[p.value[0]]}: ${p.value[2]} stocks` },
    xAxis: { type: "category", data: xLabels, name: xName, nameLocation: "middle", nameGap: 28,
      nameTextStyle: { color: t.muted }, axisLabel: { color: t.ink }, axisTick: { show: false }, axisLine: { show: false } },
    yAxis: { type: "category", data: yLabels, inverse: true, name: yName, nameLocation: "start", nameGap: 10,
      nameTextStyle: { color: t.muted, align: "right" },
      axisLabel: { color: t.ink }, axisTick: { show: false }, axisLine: { show: false } },
    visualMap: { show: false, min: 0, max, inRange: { color: t.sequential } },
    series: [{
      type: "heatmap", data, itemStyle: { borderColor: t.surface, borderWidth: 2, borderRadius: 3 },
      label: { show: true, formatter: (p: { value: [number, number, number] }) => String(p.value[2]) },
    }],
  };
}
