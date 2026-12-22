import React from "react";
import { interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { clamp, ease, rand, ramp, springAt, SPRINGS } from "./anim";
import { alpha, useTheme } from "./theme";

type Font = "display" | "body" | "mono";

/** "Ship **faster** today" -> word groups; `**x**` marks emphasis. Punctuation sticks to its word. */
export const parseEm = (text: string) => {
  const words: { w: string; em: boolean }[] = [];
  let em = false;
  text.split(/(\*\*)/).forEach((part) => {
    if (part === "**") {
      em = !em;
      return;
    }
    part.split(/(\s+)/).forEach((tok) => {
      if (!tok) return;
      if (/^\s+$/.test(tok)) words.push({ w: tok.includes("\n") ? "\n" : " ", em: false });
      else words.push({ w: tok, em });
    });
  });
  // glue adjacent non-space tokens (e.g. "**fast**" + "."); "\n" becomes its own group (line break)
  const groups: { w: string; em: boolean }[][] = [[]];
  words.forEach((t) => {
    if (t.w === " ") groups.push([]);
    else if (t.w === "\n") groups.push([{ w: "\n", em: false }], []);
    else groups[groups.length - 1].push(t);
  });
  return groups.filter((g) => g.length > 0);
};

type TextBase = {
  size?: number;
  color?: string;
  emColor?: string;
  font?: Font;
  weight?: number;
  align?: "left" | "center" | "right";
  maxWidth?: number;
  lineHeight?: number;
  letterSpacing?: string;
  style?: React.CSSProperties;
};

const useTextStyle = (p: TextBase, defaults: Partial<TextBase>): React.CSSProperties => {
  const t = useTheme();
  const font = p.font ?? defaults.font ?? "display";
  return {
    fontFamily: t.fonts[font],
    fontSize: p.size ?? defaults.size ?? 84,
    fontWeight: p.weight ?? defaults.weight ?? 700,
    lineHeight: p.lineHeight ?? defaults.lineHeight ?? 1.08,
    letterSpacing: p.letterSpacing ?? defaults.letterSpacing ?? (font === "mono" ? "0" : "-0.02em"),
    color: p.color ?? t.colors.text,
    textAlign: p.align ?? "center",
    maxWidth: p.maxWidth,
    margin: 0,
    ...p.style,
  };
};

/** Words rise + unblur one by one. `**word**` gets the emphasis colour. */
export const WordRise: React.FC<TextBase & { text: string; delay?: number; step?: number; blur?: boolean; distance?: number }> = (p) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const st = useTextStyle(p, {});
  const size = Number(st.fontSize);
  const { delay = 0, step = 3, blur = true, distance = 0.45 } = p;
  const em = p.emColor ?? t.colors.primary;
  return (
    <div style={st}>
      {parseEm(p.text).map((g, i) => {
        if (g[0].w === "\n") return <br key={i} />;
        const d = delay + i * step;
        const s = springAt(frame, fps, d, SPRINGS.soft);
        const o = ramp(frame, d, d + 7);
        return (
          <React.Fragment key={i}>
            {i > 0 ? " " : null}
            <span
              style={{
                display: "inline-block",
                whiteSpace: "nowrap",
                opacity: o,
                transform: `translateY(${(1 - s) * distance * size}px)`,
                filter: blur ? `blur(${(1 - Math.min(1, s)) * 10}px)` : undefined,
              }}
            >
              {g.map((w, k) => (
                <span key={k} style={{ color: w.em ? em : undefined }}>
                  {w.w}
                </span>
              ))}
            </span>
          </React.Fragment>
        );
      })}
    </div>
  );
};

/** Big headline: WordRise with display defaults. */
export const Headline: React.FC<TextBase & { text: string; delay?: number; step?: number }> = (p) => (
  <WordRise size={84} {...p} />
);

/** Small uppercase label above a headline. */
export const Eyebrow: React.FC<TextBase & { children: React.ReactNode; delay?: number; color?: string }> = (p) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const st = useTextStyle(p, { font: "body", size: 26, weight: 700, letterSpacing: "0.18em", lineHeight: 1.2 });
  const d = p.delay ?? 0;
  return (
    <div
      style={{
        ...st,
        color: p.color ?? t.colors.primary,
        textTransform: "uppercase",
        opacity: ramp(frame, d, d + 10),
        transform: `translateY(${ramp(frame, d, d + 14, 14, 0)}px)`,
      }}
    >
      {p.children}
    </div>
  );
};

/** Plain paragraph that fades up. */
export const Body: React.FC<TextBase & { children: React.ReactNode; delay?: number; muted?: boolean }> = (p) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const st = useTextStyle(p, { font: "body", size: 36, weight: 500, lineHeight: 1.3, letterSpacing: "0" });
  const d = p.delay ?? 0;
  return (
    <div
      style={{
        ...st,
        color: p.color ?? (p.muted ? t.colors.muted : t.colors.text),
        opacity: ramp(frame, d, d + 12),
        transform: `translateY(${ramp(frame, d, d + 16, 18, 0)}px)`,
      }}
    >
      {p.children}
    </div>
  );
};

/** Characters appear at `cps` chars/second with a blinking caret. */
export const Typewriter: React.FC<TextBase & { text: string; delay?: number; cps?: number; caret?: boolean; caretColor?: string }> = (p) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const st = useTextStyle(p, { font: "mono", size: 48, weight: 500, lineHeight: 1.25, align: "left" });
  const { delay = 0, cps = 22, caret = true } = p;
  const n = Math.max(0, Math.floor(((frame - delay) / fps) * cps));
  const shown = p.text.slice(0, n);
  const done = n >= p.text.length;
  const blink = done ? Math.floor(frame / 15) % 2 === 0 : true;
  return (
    <div style={{ ...st, whiteSpace: "pre-wrap" }}>
      {shown}
      {caret ? (
        <span
          style={{
            display: "inline-block",
            width: "0.55em",
            height: "1.05em",
            verticalAlign: "-0.15em",
            marginLeft: 2,
            background: p.caretColor ?? t.colors.primary,
            opacity: blink && frame >= delay ? 1 : 0,
          }}
        />
      ) : null}
    </div>
  );
};

/** Frames needed to type `text` at `cps`. Use it to place cues and following beats. */
export const typingFrames = (text: string, fps: number, cps = 22) => Math.ceil((text.length / cps) * fps);

/** Letters decode from random glyphs into the final text, left to right. */
export const Scramble: React.FC<TextBase & { text: string; delay?: number; duration?: number; charset?: string }> = (p) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const st = useTextStyle(p, { font: "mono", size: 72, weight: 700 });
  const { delay = 0, duration = 26, charset = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#$%&*+=<>/" } = p;
  const chars = p.text.split("");
  return (
    <div style={st}>
      {chars.map((ch, i) => {
        const resolveAt = delay + (i / Math.max(1, chars.length - 1)) * duration * 0.75 + duration * 0.25;
        if (ch === " ") return <span key={i}> </span>;
        if (frame < delay) return <span key={i} style={{ opacity: 0 }}>{ch}</span>;
        const resolved = frame >= resolveAt;
        const g = charset[Math.floor(rand(i * 31 + Math.floor(frame / 2) * 7) * charset.length)];
        return (
          <span key={i} style={{ color: resolved ? undefined : alpha(t.colors.primary, 0.9), display: "inline-block", minWidth: "0.5ch" }}>
            {resolved ? ch : g}
          </span>
        );
      })}
    </div>
  );
};

/** A marker stroke sweeps behind the text. */
export const HighlightSweep: React.FC<TextBase & { text: string; delay?: number; duration?: number; markerColor?: string; textColor?: string }> = (p) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const st = useTextStyle(p, { size: 84 });
  const { delay = 0, duration = 14 } = p;
  const w = ramp(frame, delay, delay + duration, 0, 100, ease.inOut);
  const on = w > 50;
  return (
    <span style={{ ...st, position: "relative", display: "inline-block", padding: "0 0.12em" }}>
      <span
        style={{
          position: "absolute",
          left: 0,
          bottom: "0.08em",
          height: "0.62em",
          width: `${w}%`,
          background: p.markerColor ?? alpha(t.colors.primary, t.mode === "dark" ? 0.55 : 0.28),
          borderRadius: "0.12em",
          transform: "skewX(-8deg)",
          zIndex: 0,
        }}
      />
      <span style={{ position: "relative", zIndex: 1, color: on && p.textColor ? p.textColor : undefined }}>{p.text}</span>
    </span>
  );
};

const fmt = (v: number, decimals: number, group: boolean) =>
  group
    ? v.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
    : v.toFixed(decimals);

/** Huge number that counts up (tabular digits, so it never jitters). */
export const BigNumber: React.FC<
  TextBase & { value: number; from?: number; delay?: number; duration?: number; prefix?: string; suffix?: string; decimals?: number; group?: boolean; label?: string; labelSize?: number }
> = (p) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const st = useTextStyle(p, { size: 220, weight: 800, lineHeight: 1, letterSpacing: "-0.04em" });
  const { value, from = 0, delay = 0, duration = 40, prefix = "", suffix = "", decimals = 0, group = true } = p;
  const v = interpolate(frame, [delay, delay + duration], [from, value], { ...clamp, easing: ease.out });
  const pop = 1 + 0.04 * Math.exp(-Math.max(0, frame - delay - duration) / 4) * (frame >= delay + duration ? 1 : 0);
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: p.align === "left" ? "flex-start" : "center", opacity: ramp(frame, delay - 4, delay + 4) }}>
      <div style={{ ...st, fontVariantNumeric: "tabular-nums", transform: `scale(${pop})`, color: p.color ?? t.colors.text }}>
        {prefix}
        {fmt(v, decimals, group)}
        {suffix}
      </div>
      {p.label ? (
        <div style={{ fontFamily: t.fonts.body, fontSize: p.labelSize ?? 34, color: t.colors.muted, marginTop: 12, fontWeight: 600, opacity: ramp(frame, delay + 6, delay + 18) }}>
          {p.label}
        </div>
      ) : null}
    </div>
  );
};

/** Lines slide in from alternating sides behind a mask. */
export const KineticLines: React.FC<TextBase & { lines: string[]; delay?: number; step?: number; alternate?: boolean }> = (p) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const st = useTextStyle(p, { size: 110, weight: 800, lineHeight: 1.0, letterSpacing: "-0.035em" });
  const { delay = 0, step = 6, alternate = true } = p;
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: p.align === "left" ? "flex-start" : p.align === "right" ? "flex-end" : "center" }}>
      {p.lines.map((line, i) => {
        const s = springAt(frame, fps, delay + i * step, SPRINGS.snappy);
        const dir = alternate && i % 2 ? 1 : -1;
        return (
          <div key={i} style={{ overflow: "hidden", padding: "0.04em 0.06em" }}>
            <div style={{ ...st, transform: `translateX(${(1 - s) * dir * 110}%)`, whiteSpace: "nowrap" }}>
              {parseEm(line).filter((g) => g[0].w !== "\n").map((g, k) => (
                <React.Fragment key={k}>
                  {k > 0 ? " " : null}
                  {g.map((w, j) => (
                    <span key={j} style={{ color: w.em ? p.emColor ?? t.colors.primary : undefined }}>
                      {w.w}
                    </span>
                  ))}
                </React.Fragment>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
};

/** Endless horizontal ticker of items. */
export const Marquee: React.FC<TextBase & { items: string[]; speed?: number; separator?: string; reverse?: boolean; delay?: number }> = (p) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const st = useTextStyle(p, { size: 64, weight: 700, lineHeight: 1.1 });
  const { speed = 4, separator = "•", reverse = false, delay = 0 } = p;
  const row = p.items.flatMap((it, i) => [
    <span key={`i${i}`}>{it}</span>,
    <span key={`s${i}`} style={{ color: t.colors.primary, padding: "0 0.6em" }}>
      {separator}
    </span>,
  ]);
  const x = frame * speed * (reverse ? 1 : -1);
  return (
    <div style={{ overflow: "hidden", width: "100%", opacity: ramp(frame, delay, delay + 10) }}>
      <div style={{ ...st, display: "flex", whiteSpace: "nowrap", transform: `translateX(${reverse ? x - 1600 : x}px)` }}>
        {row}
        {row}
        {row}
        {row}
      </div>
    </div>
  );
};
