import React from "react";
import { interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { clamp, ease, ramp, springAt, SPRINGS } from "./anim";
import { alpha, useTheme } from "./theme";

const fmt = (v: number, decimals = 0) => v.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

/** Inline number that counts from `from` to `value` (tabular digits). */
export const Counter: React.FC<{ value: number; from?: number; delay?: number; duration?: number; decimals?: number; prefix?: string; suffix?: string; style?: React.CSSProperties }> = ({
  value,
  from = 0,
  delay = 0,
  duration = 36,
  decimals = 0,
  prefix = "",
  suffix = "",
  style,
}) => {
  const frame = useCurrentFrame();
  const v = interpolate(frame, [delay, delay + duration], [from, value], { ...clamp, easing: ease.out });
  return (
    <span style={{ fontVariantNumeric: "tabular-nums", ...style }}>
      {prefix}
      {fmt(v, decimals)}
      {suffix}
    </span>
  );
};

export type Datum = { label: string; value: number; color?: string; highlight?: boolean };

/** Vertical bars growing with a stagger; values labelled on top. */
export const BarChart: React.FC<{
  data: Datum[];
  delay?: number;
  step?: number;
  width?: number;
  height?: number;
  max?: number;
  showValues?: boolean;
  valueSuffix?: string;
  valuePrefix?: string;
  decimals?: number;
  fontSize?: number;
  horizontal?: boolean;
}> = ({ data, delay = 0, step = 4, width = 820, height = 460, max, showValues = true, valueSuffix = "", valuePrefix = "", decimals = 0, fontSize = 26, horizontal = false }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const m = max ?? Math.max(...data.map((d) => d.value)) * 1.08;
  const colorOf = (d: Datum) => d.color ?? (d.highlight ? t.colors.primary : alpha(t.colors.text, t.mode === "dark" ? 0.28 : 0.22));
  if (horizontal) {
    return (
      <div style={{ width, display: "flex", flexDirection: "column", gap: 18, fontFamily: t.fonts.body, fontSize, color: t.colors.text }}>
        {data.map((d, i) => {
          const s = springAt(frame, fps, delay + i * step, SPRINGS.soft);
          return (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 18 }}>
              <div style={{ width: width * 0.26, textAlign: "right", fontWeight: 600, color: d.highlight ? t.colors.text : t.colors.muted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{d.label}</div>
              <div style={{ flex: 1, height: fontSize * 1.5, position: "relative" }}>
                <div style={{ height: "100%", width: `${(d.value / m) * 100 * s}%`, background: colorOf(d), borderRadius: 8 }} />
              </div>
              {showValues ? (
                <div style={{ width: width * 0.16, fontWeight: 700, fontVariantNumeric: "tabular-nums", opacity: ramp(frame, delay + i * step + 6, delay + i * step + 14) }}>
                  {valuePrefix}
                  {fmt(d.value * Math.min(1, s), decimals)}
                  {valueSuffix}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    );
  }
  const bw = (width / data.length) * 0.62;
  return (
    <div style={{ width, fontFamily: t.fonts.body }}>
      <div style={{ height, display: "flex", alignItems: "flex-end", justifyContent: "space-around", borderBottom: `2px solid ${t.colors.line}` }}>
        {data.map((d, i) => {
          const s = springAt(frame, fps, delay + i * step, SPRINGS.soft);
          const h = (d.value / m) * (height - fontSize * 1.8) * s;
          return (
            <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", width: bw }}>
              {showValues ? (
                <div style={{ fontSize, fontWeight: 700, color: d.highlight ? t.colors.primary : t.colors.text, marginBottom: 8, fontVariantNumeric: "tabular-nums", opacity: ramp(frame, delay + i * step + 4, delay + i * step + 12) }}>
                  {valuePrefix}
                  {fmt(d.value * Math.min(1, s), decimals)}
                  {valueSuffix}
                </div>
              ) : null}
              <div style={{ width: "100%", height: h, background: colorOf(d), borderRadius: "10px 10px 2px 2px", boxShadow: d.highlight ? `0 0 40px ${alpha(t.colors.primary, 0.4)}` : undefined }} />
            </div>
          );
        })}
      </div>
      <div style={{ display: "flex", justifyContent: "space-around", marginTop: 14 }}>
        {data.map((d, i) => (
          <div key={i} style={{ width: bw + 30, textAlign: "center", fontSize: fontSize * 0.85, color: t.colors.muted, fontWeight: 600, whiteSpace: "nowrap" }}>
            {d.label}
          </div>
        ))}
      </div>
    </div>
  );
};

const pathOf = (vals: number[], w: number, h: number, min: number, max: number, pad = 8) =>
  vals.map((v, i) => [pad + (i / (vals.length - 1)) * (w - pad * 2), pad + (1 - (v - min) / (max - min || 1)) * (h - pad * 2)] as const);

/** Line that draws on from left to right, with a soft area and a leading dot. */
export const LineChart: React.FC<{
  values: number[];
  delay?: number;
  duration?: number;
  width?: number;
  height?: number;
  color?: string;
  area?: boolean;
  strokeWidth?: number;
  grid?: boolean;
  labels?: string[];
  min?: number;
  max?: number;
}> = ({ values, delay = 0, duration = 40, width = 860, height = 420, color, area = true, strokeWidth = 6, grid = true, labels, min, max }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const col = color ?? t.colors.primary;
  const lo = min ?? Math.min(...values);
  const hi = max ?? Math.max(...values);
  const pts = pathOf(values, width, height, lo, hi, strokeWidth * 2);
  const d = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const p = ramp(frame, delay, delay + duration, 0, 1, ease.inOut);
  const head = Math.min(pts.length - 1, p * (pts.length - 1));
  const i0 = Math.floor(head);
  const fr = head - i0;
  const a = pts[i0];
  const b = pts[Math.min(pts.length - 1, i0 + 1)];
  const hx = a[0] + (b[0] - a[0]) * fr;
  const hy = a[1] + (b[1] - a[1]) * fr;
  const id = `lc-${Math.round(width)}-${Math.round(height)}-${values.length}`;
  return (
    <div style={{ width, fontFamily: t.fonts.body }}>
      <svg width={width} height={height} style={{ overflow: "visible" }}>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={col} stopOpacity={0.35} />
            <stop offset="100%" stopColor={col} stopOpacity={0} />
          </linearGradient>
          <clipPath id={`${id}-clip`}>
            <rect x={0} y={-20} width={hx} height={height + 40} />
          </clipPath>
        </defs>
        {grid
          ? [0.25, 0.5, 0.75, 1].map((g) => <line key={g} x1={0} x2={width} y1={height * g} y2={height * g} stroke={t.colors.line} strokeWidth={1.5} strokeDasharray="6 8" />)
          : null}
        {area ? <path d={`${d} L${pts[pts.length - 1][0]} ${height} L${pts[0][0]} ${height} Z`} fill={`url(#${id})`} clipPath={`url(#${id}-clip)`} /> : null}
        <path d={d} fill="none" stroke={col} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - p} />
        {p > 0 ? (
          <>
            <circle cx={hx} cy={hy} r={strokeWidth * 3.2} fill={alpha(col, 0.25)} />
            <circle cx={hx} cy={hy} r={strokeWidth * 1.4} fill={col} />
          </>
        ) : null}
      </svg>
      {labels ? (
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 12, fontSize: 22, color: t.colors.muted, fontWeight: 600 }}>
          {labels.map((l, i) => (
            <span key={i}>{l}</span>
          ))}
        </div>
      ) : null}
    </div>
  );
};

/** Tiny inline trend line. */
export const Sparkline: React.FC<{ values: number[]; delay?: number; duration?: number; width?: number; height?: number; color?: string; strokeWidth?: number }> = ({
  values,
  delay = 0,
  duration = 24,
  width = 220,
  height = 70,
  color,
  strokeWidth = 4,
}) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const pts = pathOf(values, width, height, Math.min(...values), Math.max(...values), strokeWidth);
  const d = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const p = ramp(frame, delay, delay + duration, 0, 1, ease.inOut);
  return (
    <svg width={width} height={height}>
      <path d={d} fill="none" stroke={color ?? t.colors.primary} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - p} />
    </svg>
  );
};

/** Donut with segments sweeping in; optional centre label. */
export const Donut: React.FC<{ data: Datum[]; delay?: number; duration?: number; size?: number; thickness?: number; center?: React.ReactNode; gapDeg?: number }> = ({
  data,
  delay = 0,
  duration = 36,
  size = 420,
  thickness = 56,
  center,
  gapDeg = 2,
}) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const total = data.reduce((s, d) => s + d.value, 0);
  const p = ramp(frame, delay, delay + duration, 0, 1, ease.inOut);
  const r = (size - thickness) / 2;
  const C = 2 * Math.PI * r;
  const palette = [t.colors.primary, t.colors.accent, t.colors.success, t.colors.warn, t.colors.muted];
  let acc = 0;
  return (
    <div style={{ position: "relative", width: size, height: size }}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={alpha(t.colors.text, 0.07)} strokeWidth={thickness} />
        {data.map((d, i) => {
          const frac = d.value / total;
          const startF = acc;
          acc += frac;
          const visible = Math.max(0, Math.min(frac, p - startF));
          const len = Math.max(0, visible * C - (gapDeg / 360) * C);
          return (
            <circle
              key={i}
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke={d.color ?? palette[i % palette.length]}
              strokeWidth={thickness}
              strokeDasharray={`${len} ${C}`}
              strokeDashoffset={-startF * C}
              strokeLinecap="butt"
            />
          );
        })}
      </svg>
      {center ? (
        <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", fontFamily: t.fonts.display, color: t.colors.text, opacity: ramp(frame, delay + duration * 0.5, delay + duration) }}>
          {center}
        </div>
      ) : null}
    </div>
  );
};

/** Circular progress to `value` (0..1) with the percentage in the middle. */
export const ProgressRing: React.FC<{ value: number; delay?: number; duration?: number; size?: number; thickness?: number; color?: string; label?: React.ReactNode; showPercent?: boolean }> = ({
  value,
  delay = 0,
  duration = 36,
  size = 320,
  thickness = 26,
  color,
  label,
  showPercent = true,
}) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const p = ramp(frame, delay, delay + duration, 0, value, ease.inOut);
  const r = (size - thickness) / 2;
  const C = 2 * Math.PI * r;
  return (
    <div style={{ position: "relative", width: size, height: size }}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={alpha(t.colors.text, 0.08)} strokeWidth={thickness} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color ?? t.colors.primary} strokeWidth={thickness} strokeLinecap="round" strokeDasharray={`${C * p} ${C}`} />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", fontFamily: t.fonts.display, color: t.colors.text }}>
        {showPercent ? <div style={{ fontSize: size * 0.24, fontWeight: 800, fontVariantNumeric: "tabular-nums", letterSpacing: "-0.03em" }}>{Math.round(p * 100)}%</div> : null}
        {label ? <div style={{ fontSize: size * 0.075, color: t.colors.muted, fontFamily: t.fonts.body, fontWeight: 600, marginTop: 4 }}>{label}</div> : null}
      </div>
    </div>
  );
};

/** Horizontal progress bar filling to `value` (0..1). */
export const ProgressBar: React.FC<{ value: number; delay?: number; duration?: number; width?: number; height?: number; color?: string }> = ({
  value,
  delay = 0,
  duration = 30,
  width = 760,
  height = 18,
  color,
}) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const p = ramp(frame, delay, delay + duration, 0, value, ease.inOut);
  return (
    <div style={{ width, height, borderRadius: height, background: alpha(t.colors.text, 0.08), overflow: "hidden" }}>
      <div style={{ width: `${p * 100}%`, height: "100%", borderRadius: height, background: color ?? t.colors.primary, boxShadow: `0 0 24px ${alpha(color ?? t.colors.primary, 0.5)}` }} />
    </div>
  );
};

export type Stat = { value: number; label: string; prefix?: string; suffix?: string; decimals?: number; tone?: "primary" | "accent" | "success" | "text" };

/** Grid of big counting stats. */
export const StatGrid: React.FC<{ stats: Stat[]; columns?: number; delay?: number; step?: number; width?: number; valueSize?: number; card?: boolean }> = ({
  stats,
  columns = 2,
  delay = 0,
  step = 6,
  width = 900,
  valueSize = 96,
  card = true,
}) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <div style={{ width, display: "grid", gridTemplateColumns: `repeat(${columns}, 1fr)`, gap: 24 }}>
      {stats.map((s, i) => {
        const d = delay + i * step;
        const sp = springAt(frame, fps, d, SPRINGS.soft);
        const col = s.tone === "text" ? t.colors.text : s.tone ? t.colors[s.tone] : t.colors.primary;
        return (
          <div
            key={i}
            style={{
              padding: card ? "34px 36px" : 0,
              borderRadius: t.radius,
              background: card ? t.colors.surface : "transparent",
              boxShadow: card ? t.shadow : undefined,
              opacity: ramp(frame, d, d + 8),
              transform: `translateY(${(1 - sp) * 40}px)`,
              fontFamily: t.fonts.body,
            }}
          >
            <div style={{ fontFamily: t.fonts.display, fontSize: valueSize, fontWeight: 800, color: col, letterSpacing: "-0.03em", lineHeight: 1 }}>
              <Counter value={s.value} delay={d + 2} duration={30} prefix={s.prefix} suffix={s.suffix} decimals={s.decimals} />
            </div>
            <div style={{ fontSize: 28, color: t.colors.muted, fontWeight: 600, marginTop: 12 }}>{s.label}</div>
          </div>
        );
      })}
    </div>
  );
};
