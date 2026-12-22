import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { ease, ramp, springAt, SPRINGS } from "./anim";
import { Icon, type IconName } from "./icons";
import { alpha, mix, useTheme } from "./theme";

export type Tone = "primary" | "accent" | "success" | "warn" | "danger" | "neutral";

const useTone = (tone: Tone) => {
  const t = useTheme();
  const dark = t.mode === "dark";
  const base =
    tone === "neutral" ? t.colors.muted : tone === "primary" ? t.colors.primary : tone === "accent" ? t.colors.accent : t.colors[tone];
  return {
    fg: tone === "neutral" ? t.colors.text : dark ? mix(base, "#ffffff", 0.15) : mix(base, "#000000", 0.1),
    bg: tone === "neutral" ? t.colors.surface2 : alpha(base, dark ? 0.16 : 0.1),
    line: tone === "neutral" ? t.colors.line : alpha(base, dark ? 0.45 : 0.35),
    solid: base,
  };
};

type Enter = "rise" | "pop" | "fade" | "none";
/** Shared entrance used by containers. */
const useEnter = (delay: number, enter: Enter) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (enter === "none") return {};
  const s = springAt(frame, fps, delay, enter === "pop" ? SPRINGS.bouncy : SPRINGS.soft);
  const o = ramp(frame, delay, delay + 8);
  if (enter === "fade") return { opacity: o };
  if (enter === "pop") return { opacity: o, transform: `scale(${0.6 + 0.4 * s})` };
  return { opacity: o, transform: `translateY(${(1 - s) * 50}px) scale(${0.96 + 0.04 * s})`, filter: `blur(${(1 - Math.min(1, s)) * 8}px)` };
};

export const Card: React.FC<{
  children: React.ReactNode;
  delay?: number;
  enter?: Enter;
  width?: number | string;
  padding?: number;
  variant?: "surface" | "glass" | "outline" | "primary";
  style?: React.CSSProperties;
}> = ({ children, delay = 0, enter = "rise", width, padding = 40, variant = "surface", style }) => {
  const t = useTheme();
  const e = useEnter(delay, enter);
  const v: React.CSSProperties =
    variant === "glass"
      ? { background: alpha(t.colors.surface, t.mode === "dark" ? 0.55 : 0.6), backdropFilter: "blur(24px)", border: `1px solid ${alpha(t.colors.text, 0.12)}` }
      : variant === "outline"
        ? { background: "transparent", border: `2px solid ${t.colors.line}` }
        : variant === "primary"
          ? { background: t.colors.primary, color: t.colors.onPrimary, boxShadow: t.shadowLg }
          : { background: t.colors.surface, boxShadow: t.shadow };
  return (
    <div style={{ borderRadius: t.radius, padding, width, fontFamily: t.fonts.body, color: t.colors.text, ...v, ...e, ...style }}>
      {children}
    </div>
  );
};

/** Desktop browser chrome around content. */
export const BrowserWindow: React.FC<{
  children: React.ReactNode;
  url?: string;
  width?: number;
  height?: number;
  delay?: number;
  enter?: Enter;
  style?: React.CSSProperties;
}> = ({ children, url, width = 900, height = 600, delay = 0, enter = "rise", style }) => {
  const t = useTheme();
  const e = useEnter(delay, enter);
  const bar = t.mode === "dark" ? mix(t.colors.surface, "#000000", 0.25) : mix(t.colors.surface, t.colors.bg, 0.7);
  return (
    <div style={{ width, height, borderRadius: Math.min(t.radius, 18), overflow: "hidden", background: t.colors.surface, boxShadow: t.shadowLg, display: "flex", flexDirection: "column", ...e, ...style }}>
      <div style={{ height: 52, background: bar, display: "flex", alignItems: "center", padding: "0 18px", gap: 9, borderBottom: `1px solid ${t.colors.line}`, flexShrink: 0 }}>
        {["#ff5f57", "#febc2e", "#28c840"].map((c) => (
          <div key={c} style={{ width: 14, height: 14, borderRadius: 7, background: c }} />
        ))}
        {url ? (
          <div style={{ marginLeft: 18, flex: 1, height: 32, borderRadius: 8, background: alpha(t.colors.text, 0.06), display: "flex", alignItems: "center", gap: 8, padding: "0 14px", fontFamily: t.fonts.body, fontSize: 18, color: t.colors.muted }}>
            <Icon name="lock" size={15} color={t.colors.muted} />
            {url}
          </div>
        ) : null}
      </div>
      <div style={{ flex: 1, position: "relative", overflow: "hidden" }}>{children}</div>
    </div>
  );
};

/** Modern phone bezel (9 : 19.5) with island and status bar. */
export const PhoneFrame: React.FC<{
  children: React.ReactNode;
  width?: number;
  delay?: number;
  enter?: Enter;
  tilt?: number;
  screenColor?: string;
  time?: string;
  style?: React.CSSProperties;
}> = ({ children, width = 400, delay = 0, enter = "rise", tilt = 0, screenColor, time = "9:41", style }) => {
  const t = useTheme();
  const e = useEnter(delay, enter);
  const h = width * 2.05;
  const bez = width * 0.035;
  const statusColor = t.colors.text;
  return (
    <div
      style={{
        width,
        height: h,
        borderRadius: width * 0.16,
        background: t.mode === "dark" ? "#1b1d22" : "#111317",
        padding: bez,
        boxShadow: `${t.shadowLg}, inset 0 0 0 2px rgba(255,255,255,0.08)`,
        ...e,
        transform: `${(e as { transform?: string }).transform ?? ""} rotate(${tilt}deg)`,
        ...style,
      }}
    >
      <div style={{ position: "relative", width: "100%", height: "100%", borderRadius: width * 0.13, overflow: "hidden", background: screenColor ?? t.colors.bg }}>
        <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: width * 0.13, display: "flex", alignItems: "center", justifyContent: "space-between", padding: `0 ${width * 0.09}px`, fontFamily: t.fonts.body, fontWeight: 700, fontSize: width * 0.04, color: statusColor, zIndex: 3 }}>
          <span>{time}</span>
          <span style={{ display: "flex", gap: width * 0.012, alignItems: "flex-end" }}>
            {[0.4, 0.6, 0.8, 1].map((k) => (
              <span key={k} style={{ width: width * 0.01, height: width * 0.03 * k, background: statusColor, borderRadius: 2 }} />
            ))}
          </span>
        </div>
        <div style={{ position: "absolute", top: width * 0.03, left: "50%", transform: "translateX(-50%)", width: width * 0.3, height: width * 0.075, borderRadius: width, background: "#000", zIndex: 4 }} />
        <div style={{ position: "absolute", inset: 0, paddingTop: width * 0.14 }}>{children}</div>
      </div>
    </div>
  );
};

/** `at` pins a line to a local frame (e.g. a cue) instead of following the previous line. */
export type TermLine = { cmd?: string; out?: string; tone?: Tone | "muted"; wait?: number; at?: number; prompt?: string };

/** When each terminal line starts and finishes (local frames). Use it to place cues. */
export const terminalSchedule = (lines: TermLine[], fps: number, { delay = 0, cps = 26, gap = 6 } = {}) => {
  let f = delay;
  return lines.map((l) => {
    f += l.wait ?? 0;
    if (l.at != null) f = Math.max(f, l.at);
    const start = f;
    const end = l.cmd != null ? start + Math.ceil((l.cmd.length / cps) * fps) : start;
    f = end + (l.cmd != null ? gap + 4 : gap);
    return { start, end };
  });
};

/** Terminal: `cmd` lines type out after a prompt, `out` lines appear. */
export const Terminal: React.FC<{
  lines: TermLine[];
  delay?: number;
  cps?: number;
  gap?: number;
  width?: number;
  height?: number;
  title?: string;
  fontSize?: number;
  enter?: Enter;
  style?: React.CSSProperties;
}> = ({ lines, delay = 0, cps = 26, gap = 6, width = 900, height, title = "zsh", fontSize = 28, enter = "rise", style }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const e = useEnter(delay - 6, enter);
  const sched = terminalSchedule(lines, fps, { delay, cps, gap });
  const bg = t.mode === "dark" ? mix(t.colors.bg, "#000000", 0.45) : "#0f1115";
  const fg = t.mode === "dark" ? t.colors.text : "#e8eaed";
  const toneColor = (tone?: TermLine["tone"]) =>
    tone === "muted" || tone === undefined ? alpha(fg, 0.62) : tone === "neutral" ? fg : tone === "primary" ? t.colors.primary : tone === "accent" ? t.colors.accent : t.colors[tone];
  return (
    <div style={{ width, height, borderRadius: Math.min(t.radius, 16), overflow: "hidden", background: bg, boxShadow: t.shadowLg, fontFamily: t.fonts.mono, ...e, ...style }}>
      <div style={{ height: 46, display: "flex", alignItems: "center", gap: 8, padding: "0 16px", background: alpha("#ffffff", 0.04), borderBottom: `1px solid ${alpha("#ffffff", 0.07)}` }}>
        {["#ff5f57", "#febc2e", "#28c840"].map((c) => (
          <div key={c} style={{ width: 13, height: 13, borderRadius: 7, background: c }} />
        ))}
        <div style={{ flex: 1, textAlign: "center", color: alpha(fg, 0.5), fontSize: 17, marginRight: 50 }}>{title}</div>
      </div>
      <div style={{ padding: "22px 28px", fontSize, lineHeight: 1.45, color: fg }}>
        {lines.map((l, i) => {
          const s = sched[i];
          if (frame < s.start) return null;
          if (l.cmd != null) {
            const n = Math.floor(((frame - s.start) / fps) * cps);
            const typing = frame < s.end + gap;
            const nextStarted = i + 1 < lines.length && frame >= sched[i + 1].start;
            return (
              <div key={i} style={{ whiteSpace: "pre-wrap" }}>
                <span style={{ color: t.colors.primary }}>{l.prompt ?? "$"} </span>
                {l.cmd.slice(0, n)}
                {!nextStarted && (typing || Math.floor(frame / 15) % 2 === 0) ? (
                  <span style={{ display: "inline-block", width: "0.55em", height: "1.05em", verticalAlign: "-0.18em", background: fg, marginLeft: 2 }} />
                ) : null}
              </div>
            );
          }
          return (
            <div key={i} style={{ whiteSpace: "pre-wrap", color: toneColor(l.tone), opacity: ramp(frame, s.start, s.start + 4) }}>
              {l.out}
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ---------- code ----------
const KW = /^(const|let|var|function|return|if|else|for|while|import|from|export|default|async|await|new|class|extends|type|interface|fn|pub|use|impl|struct|def|self|true|false|null|undefined|None|in|of)$/;
type Tok = { s: string; k: "kw" | "str" | "num" | "com" | "fn" | "pun" | "id" | "ws" };
const tokenize = (line: string): Tok[] => {
  const out: Tok[] = [];
  const re = /(\/\/.*$|#.*$|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`|\b\d+(?:\.\d+)?\b|[A-Za-z_$][\w$]*|\s+|.)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) {
    const s = m[0];
    let k: Tok["k"] = "pun";
    if (/^\s+$/.test(s)) k = "ws";
    else if (s.startsWith("//") || (s.startsWith("#") && s.length > 1 && /^#\s/.test(s))) k = "com";
    else if (/^["'`]/.test(s)) k = "str";
    else if (/^\d/.test(s)) k = "num";
    else if (KW.test(s)) k = "kw";
    else if (/^[A-Za-z_$]/.test(s)) k = line.slice(re.lastIndex).startsWith("(") ? "fn" : "id";
    out.push({ s, k });
  }
  return out;
};

/** Code panel with light syntax colouring, optional typing and an animated line highlight. */
export const CodeBlock: React.FC<{
  code: string;
  delay?: number;
  /** chars/second; 0 = lines fade in one by one. */
  cps?: number;
  lineStep?: number;
  highlight?: { lines: number[]; at: number };
  width?: number;
  fontSize?: number;
  title?: string;
  lineNumbers?: boolean;
  enter?: Enter;
  style?: React.CSSProperties;
}> = ({ code, delay = 0, cps = 0, lineStep = 3, highlight, width = 900, fontSize = 26, title, lineNumbers = true, enter = "rise", style }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const e = useEnter(delay - 6, enter);
  const lines = code.replace(/\n$/, "").split("\n");
  const dark = true;
  const bg = t.mode === "dark" ? mix(t.colors.bg, "#000000", 0.4) : "#13161c";
  const fg = "#e6e8ee";
  const col: Record<Tok["k"], string> = {
    kw: t.colors.accent,
    str: dark ? "#a5e3a0" : "#2b7a3d",
    num: "#f5b971",
    com: alpha(fg, 0.42),
    fn: t.colors.primary,
    pun: alpha(fg, 0.7),
    id: fg,
    ws: fg,
  };
  const total = cps > 0 ? Math.floor(((frame - delay) / fps) * cps) : Infinity;
  let used = 0;
  const hl = highlight ? ramp(frame, highlight.at, highlight.at + 10) : 0;
  return (
    <div style={{ width, borderRadius: Math.min(t.radius, 16), overflow: "hidden", background: bg, boxShadow: t.shadowLg, fontFamily: t.fonts.mono, ...e, ...style }}>
      {title ? (
        <div style={{ height: 46, display: "flex", alignItems: "center", padding: "0 20px", color: alpha(fg, 0.55), fontSize: 18, borderBottom: `1px solid ${alpha("#ffffff", 0.07)}` }}>
          {title}
        </div>
      ) : null}
      <div style={{ padding: "20px 0", fontSize, lineHeight: 1.55 }}>
        {lines.map((line, i) => {
          const start = used;
          used += line.length + 1;
          const visibleChars = cps > 0 ? Math.max(0, Math.min(line.length, total - start)) : line.length;
          const lineOpacity = cps > 0 ? (total >= start ? 1 : 0) : ramp(frame, delay + i * lineStep, delay + i * lineStep + 6);
          const isHl = highlight?.lines.includes(i + 1);
          const dim = highlight && !isHl ? 1 - 0.55 * hl : 1;
          let left = visibleChars;
          return (
            <div
              key={i}
              style={{
                display: "flex",
                padding: "0 24px",
                whiteSpace: "pre",
                opacity: lineOpacity * dim,
                background: isHl ? alpha(t.colors.primary, 0.18 * hl) : "transparent",
                boxShadow: isHl ? `inset ${4 * hl}px 0 0 ${t.colors.primary}` : undefined,
              }}
            >
              {lineNumbers ? <span style={{ width: 44, color: alpha(fg, 0.3), flexShrink: 0, textAlign: "right", marginRight: 22 }}>{i + 1}</span> : null}
              <span>
                {tokenize(line).map((tk, k) => {
                  if (left <= 0) return null;
                  const s = tk.s.slice(0, left);
                  left -= tk.s.length;
                  return (
                    <span key={k} style={{ color: col[tk.k] }}>
                      {s}
                    </span>
                  );
                })}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ---------- lists / tables ----------
export const List: React.FC<{
  items: (string | React.ReactNode)[];
  delay?: number;
  step?: number;
  icon?: IconName | null;
  iconTone?: Tone;
  fontSize?: number;
  gap?: number;
  width?: number | string;
  checkOff?: boolean;
}> = ({ items, delay = 0, step = 5, icon = "check", iconTone = "success", fontSize = 36, gap = 22, width }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const tone = useTone(iconTone);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap, width, fontFamily: t.fonts.body, fontSize, color: t.colors.text, fontWeight: 600 }}>
      {items.map((it, i) => {
        const d = delay + i * step;
        const s = springAt(frame, fps, d, SPRINGS.snappy);
        return (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 18, opacity: ramp(frame, d, d + 6), transform: `translateX(${(1 - s) * -40}px)` }}>
            {icon ? (
              <span style={{ width: fontSize * 1.25, height: fontSize * 1.25, borderRadius: "50%", background: tone.bg, border: `2px solid ${tone.line}`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <Icon name={icon} size={fontSize * 0.72} color={tone.fg} strokeWidth={2.6} progress={ramp(frame, d + 4, d + 14)} />
              </span>
            ) : null}
            <span>{it}</span>
          </div>
        );
      })}
    </div>
  );
};

export const Table: React.FC<{
  columns: string[];
  rows: (string | React.ReactNode)[][];
  delay?: number;
  step?: number;
  width?: number;
  fontSize?: number;
  align?: ("left" | "right" | "center")[];
  highlightRow?: number;
  highlightAt?: number;
  enter?: Enter;
}> = ({ columns, rows, delay = 0, step = 4, width = 880, fontSize = 28, align, highlightRow, highlightAt = 0, enter = "rise" }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const e = useEnter(delay - 4, enter);
  const hl = highlightRow != null ? ramp(frame, highlightAt, highlightAt + 10) : 0;
  const cell = (k: number): React.CSSProperties => ({ flex: k === 0 ? 1.6 : 1, textAlign: align?.[k] ?? (k === 0 ? "left" : "right"), whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" });
  return (
    <div style={{ width, background: t.colors.surface, borderRadius: Math.min(t.radius, 20), boxShadow: t.shadow, overflow: "hidden", fontFamily: t.fonts.body, fontSize, color: t.colors.text, ...e }}>
      <div style={{ display: "flex", gap: 20, padding: "18px 28px", background: t.colors.surface2, color: t.colors.muted, fontWeight: 700, fontSize: fontSize * 0.72, textTransform: "uppercase", letterSpacing: "0.08em" }}>
        {columns.map((c, k) => (
          <div key={k} style={cell(k)}>
            {c}
          </div>
        ))}
      </div>
      {rows.map((r, i) => {
        const d = delay + 6 + i * step;
        const on = i === highlightRow;
        return (
          <div
            key={i}
            style={{
              display: "flex",
              gap: 20,
              padding: "18px 28px",
              borderTop: `1px solid ${t.colors.line}`,
              opacity: ramp(frame, d, d + 6) * (highlightRow != null && !on ? 1 - 0.45 * hl : 1),
              transform: `translateY(${ramp(frame, d, d + 10, 16, 0)}px) scale(${on ? 1 + 0.02 * hl : 1})`,
              background: on ? alpha(t.colors.primary, 0.12 * hl) : "transparent",
              boxShadow: on ? `inset ${5 * hl}px 0 0 ${t.colors.primary}` : undefined,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {r.map((v, k) => (
              <div key={k} style={{ ...cell(k), fontWeight: k === 0 ? 600 : 500 }}>
                {v}
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
};

// ---------- small pieces ----------
export const Chip: React.FC<{ children: React.ReactNode; tone?: Tone; icon?: IconName; delay?: number; size?: number; enter?: Enter; solid?: boolean }> = ({
  children,
  tone = "primary",
  icon,
  delay = 0,
  size = 28,
  enter = "pop",
  solid = false,
}) => {
  const t = useTheme();
  const c = useTone(tone);
  const e = useEnter(delay, enter);
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: size * 0.4,
        padding: `${size * 0.38}px ${size * 0.85}px`,
        borderRadius: 999,
        background: solid ? c.solid : c.bg,
        color: solid ? t.colors.onPrimary : c.fg,
        border: `2px solid ${solid ? c.solid : c.line}`,
        fontFamily: t.fonts.body,
        fontWeight: 650,
        fontSize: size,
        whiteSpace: "nowrap",
        ...e,
      }}
    >
      {icon ? <Icon name={icon} size={size * 0.95} color={solid ? t.colors.onPrimary : c.fg} strokeWidth={2.4} /> : null}
      {children}
    </span>
  );
};

/** Compact count / status badge. */
export const Badge: React.FC<{ children: React.ReactNode; tone?: Tone; delay?: number; size?: number }> = ({ children, tone = "danger", delay = 0, size = 26 }) => {
  const t = useTheme();
  const c = useTone(tone);
  const e = useEnter(delay, "pop");
  return (
    <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", minWidth: size * 1.5, height: size * 1.5, padding: `0 ${size * 0.45}px`, borderRadius: 999, background: c.solid, color: t.colors.onPrimary, fontFamily: t.fonts.body, fontWeight: 800, fontSize: size, ...e }}>
      {children}
    </span>
  );
};

/** Button that presses down at `pressAt` and releases with a ripple. */
export const Button: React.FC<{ children: React.ReactNode; pressAt?: number; delay?: number; tone?: Tone; size?: number; icon?: IconName; variant?: "solid" | "outline"; enter?: Enter; width?: number | string }> = ({
  children,
  pressAt,
  delay = 0,
  tone = "primary",
  size = 34,
  icon,
  variant = "solid",
  enter = "rise",
  width,
}) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const c = useTone(tone);
  const e = useEnter(delay, enter);
  const press = pressAt == null ? 0 : frame < pressAt ? 0 : 1 - springAt(frame, fps, pressAt + 3, SPRINGS.snappy);
  const pressed = pressAt != null && frame >= pressAt && frame < pressAt + 3 ? 1 : press;
  const rip = pressAt == null ? 0 : ramp(frame, pressAt, pressAt + 18, 0, 1, ease.out);
  const solid = variant === "solid";
  return (
    <div style={{ display: "inline-block", width, ...e }}>
      <div
        style={{
          position: "relative",
          overflow: "hidden",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: size * 0.4,
          padding: `${size * 0.6}px ${width != null ? size * 0.7 : size * 1.2}px`,
          whiteSpace: "nowrap",
          borderRadius: Math.min(t.radius, size),
          background: solid ? c.solid : "transparent",
          border: solid ? "none" : `2px solid ${c.line}`,
          color: solid ? (tone === "accent" ? t.colors.onAccent : t.colors.onPrimary) : c.fg,
          fontFamily: t.fonts.body,
          fontWeight: 700,
          fontSize: size,
          transform: `scale(${1 - 0.06 * pressed})`,
          boxShadow: solid ? `0 ${10 - 7 * pressed}px ${28 - 16 * pressed}px ${alpha(c.solid, 0.35)}` : undefined,
        }}
      >
        {pressAt != null && rip > 0 && rip < 1 ? (
          <div style={{ position: "absolute", left: "50%", top: "50%", width: 600 * rip, height: 600 * rip, marginLeft: -300 * rip, marginTop: -300 * rip, borderRadius: "50%", background: alpha("#ffffff", 0.3 * (1 - rip)) }} />
        ) : null}
        {icon ? <Icon name={icon} size={size * 1.05} color="currentColor" strokeWidth={2.4} /> : null}
        {children}
      </div>
    </div>
  );
};

/** Notification toast that springs in and can leave at `outAt`. */
export const Toast: React.FC<{
  title: string;
  body?: string;
  icon?: IconName;
  tone?: Tone;
  delay?: number;
  outAt?: number;
  from?: "top" | "bottom" | "right" | "left";
  width?: number;
  meta?: string;
}> = ({ title, body, icon: iconName = "bell", tone = "primary", delay = 0, outAt, from = "top", width = 760, meta }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const c = useTone(tone);
  const sIn = springAt(frame, fps, delay, SPRINGS.snappy);
  const sOut = outAt != null ? springAt(frame, fps, outAt, SPRINGS.snappy) : 0;
  const k = sIn - sOut;
  const off = (1 - k) * 160;
  const fs = Math.round(Math.min(28, Math.max(18, width / 15)));
  const icon = Math.round(fs * 2.2);
  const tr = from === "top" ? `translateY(${-off}px)` : from === "bottom" ? `translateY(${off}px)` : from === "left" ? `translateX(${-off * 3}px)` : `translateX(${off * 3}px)`;
  return (
    <div
      style={{
        width,
        display: "flex",
        alignItems: "center",
        gap: fs * 0.75,
        padding: `${fs * 0.75}px ${fs}px`,
        borderRadius: Math.min(t.radius + 4, 30),
        background: t.mode === "dark" ? alpha(mix(t.colors.surface, "#ffffff", 0.04), 0.92) : alpha("#ffffff", 0.94),
        boxShadow: t.shadowLg,
        backdropFilter: "blur(20px)",
        fontFamily: t.fonts.body,
        transform: tr,
        opacity: Math.min(1, k * 2),
      }}
    >
      <div style={{ width: icon, height: icon, borderRadius: icon * 0.28, background: c.solid, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
        <Icon name={iconName} size={icon * 0.56} color={t.colors.onPrimary} strokeWidth={2.3} />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        {meta ? <div style={{ fontSize: fs * 0.72, color: t.colors.muted, fontWeight: 600, marginBottom: 2 }}>{meta}</div> : null}
        <div style={{ fontSize: fs, fontWeight: 700, color: t.colors.text, lineHeight: 1.2 }}>{title}</div>
        {body ? <div style={{ fontSize: fs * 0.85, color: t.colors.muted, marginTop: 4, lineHeight: 1.25 }}>{body}</div> : null}
      </div>
    </div>
  );
};

/** Text field that focuses at `focusAt` and types `value` from `typeAt`. */
export const InputField: React.FC<{
  value: string;
  placeholder?: string;
  label?: string;
  typeAt?: number;
  focusAt?: number;
  /** Frame the field loses focus (e.g. when the next field starts). */
  blurAt?: number;
  cps?: number;
  width?: number;
  fontSize?: number;
  icon?: IconName;
  mono?: boolean;
  delay?: number;
  enter?: Enter;
}> = ({ value, placeholder = "", label, typeAt = 10, focusAt, blurAt, cps = 20, width = 760, fontSize = 32, icon, mono, delay = 0, enter = "rise" }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const e = useEnter(delay, enter);
  const fAt = focusAt ?? typeAt - 6;
  const focus = ramp(frame, fAt, fAt + 8) * (blurAt != null ? 1 - ramp(frame, blurAt, blurAt + 8) : 1);
  const n = Math.max(0, Math.floor(((frame - typeAt) / fps) * cps));
  const shown = value.slice(0, n);
  const caretOn = focus > 0.5 && (n < value.length ? true : Math.floor(frame / 15) % 2 === 0);
  const showPlaceholder = !shown && (frame < fAt + 4 || (blurAt != null && frame >= blurAt));
  return (
    <div style={{ width, fontFamily: t.fonts.body, ...e }}>
      {label ? <div style={{ fontSize: fontSize * 0.7, fontWeight: 650, color: t.colors.muted, marginBottom: 12 }}>{label}</div> : null}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 16,
          padding: `${fontSize * 0.62}px ${fontSize * 0.8}px`,
          borderRadius: Math.min(t.radius, 18),
          background: t.colors.surface,
          border: `2px solid ${mix(t.colors.line, t.colors.primary, focus)}`,
          boxShadow: `0 0 0 ${6 * focus}px ${alpha(t.colors.primary, 0.18)}, ${t.shadow}`,
          fontSize,
          fontFamily: mono ? t.fonts.mono : t.fonts.body,
          color: t.colors.text,
          whiteSpace: "nowrap",
          overflow: "hidden",
        }}
      >
        {icon ? <Icon name={icon} size={fontSize} color={t.colors.muted} /> : null}
        <span style={{ color: shown ? t.colors.text : t.colors.muted }}>{shown || (showPlaceholder ? placeholder : "")}</span>
        <span style={{ width: 3, height: fontSize * 1.1, background: t.colors.primary, opacity: caretOn ? 1 : 0, marginLeft: -12 }} />
      </div>
    </div>
  );
};

export type CursorPoint = { x: number; y: number; at: number };

/** Animated pointer moving through waypoints (scene px), with click ripples at `clicks` frames. */
export const Cursor: React.FC<{ path: CursorPoint[]; clicks?: number[]; size?: number; color?: string; delay?: number; hideAfter?: number }> = ({
  path,
  clicks = [],
  size = 44,
  color,
  hideAfter,
}) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  if (path.length === 0) return null;
  let x = path[0].x;
  let y = path[0].y;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    if (frame >= a.at) {
      const p = ramp(frame, a.at, b.at, 0, 1, ease.inOut);
      x = a.x + (b.x - a.x) * p;
      y = a.y + (b.y - a.y) * p;
    }
  }
  const appear = ramp(frame, path[0].at - 8, path[0].at);
  const gone = hideAfter != null ? 1 - ramp(frame, hideAfter, hideAfter + 8) : 1;
  const press = clicks.reduce((m, c) => Math.max(m, frame >= c && frame < c + 8 ? 1 - Math.abs(frame - c - 3) / 5 : 0), 0);
  const fill = color ?? (t.mode === "dark" ? "#ffffff" : "#111111");
  const stroke = t.mode === "dark" ? "#111111" : "#ffffff";
  return (
    <>
      {clicks.map((c, i) => {
        const r = ramp(frame, c, c + 20);
        if (frame < c || r >= 1) return null;
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: x - 50 * r,
              top: y - 50 * r,
              width: 100 * r,
              height: 100 * r,
              borderRadius: "50%",
              border: `4px solid ${alpha(t.colors.primary, 1 - r)}`,
              background: alpha(t.colors.primary, 0.15 * (1 - r)),
              zIndex: 50,
            }}
          />
        );
      })}
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        style={{ position: "absolute", left: x - 4, top: y - 2, opacity: appear * gone, transform: `scale(${1 - 0.18 * press})`, transformOrigin: "4px 2px", zIndex: 51, filter: "drop-shadow(0 4px 8px rgba(0,0,0,0.35))" }}
      >
        <path d="M4 2 L4 19 L8.6 14.8 L11.6 21.5 L14.6 20.2 L11.7 13.6 L18 13.4 Z" fill={fill} stroke={stroke} strokeWidth={1.4} strokeLinejoin="round" />
      </svg>
    </>
  );
};
