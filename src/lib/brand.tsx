import React from "react";
import { Img, useCurrentFrame, useVideoConfig } from "remotion";
import { ramp, springAt, SPRINGS } from "./anim";
import { Icon } from "./icons";
import { asset } from "./media";
import { alpha, useLayout, useTheme } from "./theme";
import { WordRise } from "./typography";

/** Brand logo from `brand.logo` (asset), else a monogram tile. */
export const Logo: React.FC<{ size?: number; delay?: number; src?: string; spin?: boolean }> = ({ size = 120, delay = 0, src, spin }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = springAt(frame, fps, delay, SPRINGS.bouncy);
  const file = src ?? t.logo;
  const rot = spin ? (1 - s) * -90 : 0;
  const style: React.CSSProperties = { width: size, height: size, transform: `scale(${s}) rotate(${rot}deg)`, opacity: ramp(frame, delay, delay + 6), flexShrink: 0 };
  if (file) return <Img src={/^(https?:|data:|\/)/.test(file) ? file : asset(file)} style={{ ...style, objectFit: "contain" }} />;
  return (
    <div
      style={{
        ...style,
        borderRadius: size * 0.26,
        background: `linear-gradient(135deg, ${t.colors.primary}, ${t.colors.accent})`,
        color: t.colors.onPrimary,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontFamily: t.fonts.display,
        fontWeight: 800,
        fontSize: size * 0.52,
        boxShadow: `0 12px 40px ${alpha(t.colors.primary, 0.35)}`,
      }}
    >
      {t.name.slice(0, 1).toUpperCase()}
    </div>
  );
};

/** The product name set in the display font. */
export const Wordmark: React.FC<{ size?: number; delay?: number; text?: string; color?: string; logo?: boolean }> = ({ size = 120, delay = 0, text, color, logo = false }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = springAt(frame, fps, delay, SPRINGS.soft);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: size * 0.3 }}>
      {logo ? <Logo size={size * 0.95} delay={delay} /> : null}
      <div
        style={{
          fontFamily: t.fonts.display,
          fontSize: size,
          fontWeight: 800,
          letterSpacing: "-0.035em",
          color: color ?? t.colors.text,
          lineHeight: 1,
          opacity: ramp(frame, delay, delay + 8),
          transform: `translateY(${(1 - s) * 30}px)`,
          filter: `blur(${(1 - Math.min(1, s)) * 8}px)`,
          whiteSpace: "nowrap",
        }}
      >
        {text ?? t.name}
      </div>
    </div>
  );
};

/** Rounded pill with the URL (or any CTA text). */
export const UrlPill: React.FC<{ text?: string; delay?: number; size?: number; solid?: boolean }> = ({ text, delay = 0, size = 36, solid = true }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = springAt(frame, fps, delay, SPRINGS.snappy);
  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: size * 0.45,
        padding: `${size * 0.5}px ${size * 1.05}px`,
        borderRadius: 999,
        background: solid ? t.colors.primary : "transparent",
        border: solid ? "none" : `2px solid ${t.colors.line}`,
        color: solid ? t.colors.onPrimary : t.colors.text,
        fontFamily: t.fonts.body,
        fontWeight: 700,
        fontSize: size,
        opacity: ramp(frame, delay, delay + 6),
        transform: `scale(${0.7 + 0.3 * s})`,
        boxShadow: solid ? `0 14px 40px ${alpha(t.colors.primary, 0.35)}` : undefined,
        whiteSpace: "nowrap",
      }}
    >
      {text ?? t.url}
      <Icon name="arrow-right" size={size * 0.95} color="currentColor" strokeWidth={2.6} />
    </div>
  );
};

/** Data attribution line (from `brand.attribution` unless `text` is given). Pinned to the bottom. */
export const Attribution: React.FC<{ text?: string; delay?: number; size?: number }> = ({ text, delay = 6, size }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const L = useLayout();
  const s = text ?? t.attribution;
  if (!s) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: L.vertical ? 130 : 40,
        textAlign: "center",
        fontFamily: t.fonts.body,
        fontSize: size ?? (L.vertical ? 30 : 24),
        fontWeight: 500,
        color: t.colors.muted,
        opacity: ramp(frame, delay, delay + 10),
        zIndex: 60,
      }}
    >
      {s}
    </div>
  );
};

/**
 * End card built from blocks. Every prop is optional; pass `children` to add your own block
 * (e.g. a Chip row) under the tagline.
 */
export const EndCard: React.FC<{
  tagline?: string;
  url?: string;
  delay?: number;
  logo?: boolean;
  wordmarkSize?: number;
  taglineSize?: number;
  attribution?: boolean | string;
  children?: React.ReactNode;
}> = ({ tagline, url, delay = 0, logo = true, wordmarkSize = 132, taglineSize = 46, attribution = true, children }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const rule = ramp(frame, delay + 14, delay + 30);
  const tl = tagline ?? t.tagline;
  const u = url ?? t.url;
  return (
    <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 34 }}>
      {logo ? <Logo size={wordmarkSize * 0.9} delay={delay} spin /> : null}
      <Wordmark size={wordmarkSize} delay={delay + 4} />
      <div style={{ width: 160 * rule, height: 5, borderRadius: 3, background: t.colors.primary }} />
      {tl ? <WordRise text={tl} size={taglineSize} delay={delay + 18} font="body" weight={600} color={t.colors.muted} maxWidth={860} lineHeight={1.25} letterSpacing="-0.01em" /> : null}
      {children}
      {u ? <UrlPill text={u} delay={delay + 30} /> : null}
      {attribution ? <Attribution text={typeof attribution === "string" ? attribution : undefined} delay={delay + 36} /> : null}
    </div>
  );
};
