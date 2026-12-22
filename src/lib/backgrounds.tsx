import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { alpha, mix, useTheme } from "./theme";
import type { BackgroundStyle } from "./types";

export const SolidBg: React.FC<{ color?: string }> = ({ color }) => {
  const t = useTheme();
  return <AbsoluteFill style={{ background: color ?? t.colors.bg }} />;
};

/** Slowly drifting radial/linear gradient. */
export const GradientBg: React.FC<{ colors?: string[]; angle?: number; drift?: number }> = ({ colors, angle = 160, drift = 1 }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const cs = colors ?? [t.colors.bg, mix(t.colors.bg, t.colors.primary, t.mode === "dark" ? 0.22 : 0.12)];
  const a = angle + Math.sin(frame / 120) * 8 * drift;
  const x = 50 + Math.sin(frame / 90) * 8 * drift;
  const glow = t.mode === "dark" ? alpha(t.colors.primary, 0.18) : "rgba(255,255,255,0.65)";
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(90% 70% at ${x}% 25%, ${glow} 0%, transparent 70%), linear-gradient(${a}deg, ${cs.join(", ")})`,
      }}
    />
  );
};

/** Soft blurred colour blobs drifting on Lissajous paths. */
export const MeshBg: React.FC<{ colors?: string[]; blur?: number; speed?: number; opacity?: number }> = ({
  colors,
  blur = 120,
  speed = 1,
  opacity,
}) => {
  const t = useTheme();
  const frame = useCurrentFrame() * speed;
  const { width, height } = useVideoConfig();
  const cs = colors ?? [t.colors.primary, t.colors.accent, mix(t.colors.primary, t.colors.bg, 0.4)];
  const o = opacity ?? (t.mode === "dark" ? 0.45 : 0.6);
  const blobs = cs.map((c, i) => {
    const ph = i * 2.1;
    const x = 0.5 + 0.32 * Math.sin(frame / (140 + i * 23) + ph);
    const y = 0.5 + 0.3 * Math.cos(frame / (170 + i * 31) + ph * 1.3);
    const r = Math.max(width, height) * (0.42 + 0.08 * Math.sin(frame / 100 + i));
    return (
      <div
        key={i}
        style={{
          position: "absolute",
          left: x * width - r / 2,
          top: y * height - r / 2,
          width: r,
          height: r,
          borderRadius: "50%",
          background: c,
          opacity: o,
          filter: `blur(${blur}px)`,
        }}
      />
    );
  });
  return <AbsoluteFill style={{ background: t.colors.bg, overflow: "hidden" }}>{blobs}</AbsoluteFill>;
};

/** Line grid, optionally scrolling and faded towards the edges. */
export const GridBg: React.FC<{ size?: number; color?: string; scroll?: number; fade?: boolean; lineWidth?: number }> = ({
  size = 64,
  color,
  scroll = 0.25,
  fade = true,
  lineWidth = 1,
}) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const col = color ?? alpha(t.colors.text, t.mode === "dark" ? 0.07 : 0.06);
  const off = (frame * scroll) % size;
  return (
    <AbsoluteFill style={{ background: t.colors.bg }}>
      <AbsoluteFill
        style={{
          backgroundImage: `linear-gradient(${col} ${lineWidth}px, transparent ${lineWidth}px), linear-gradient(90deg, ${col} ${lineWidth}px, transparent ${lineWidth}px)`,
          backgroundSize: `${size}px ${size}px`,
          backgroundPosition: `${off}px ${off}px`,
          maskImage: fade ? "radial-gradient(ellipse 75% 70% at 50% 45%, black 30%, transparent 100%)" : undefined,
          WebkitMaskImage: fade ? "radial-gradient(ellipse 75% 70% at 50% 45%, black 30%, transparent 100%)" : undefined,
        }}
      />
    </AbsoluteFill>
  );
};

/** Dot matrix with a gentle breathing scale. */
export const DotsBg: React.FC<{ gap?: number; size?: number; color?: string; fade?: boolean }> = ({ gap = 36, size = 2.2, color, fade = true }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const col = color ?? alpha(t.colors.text, t.mode === "dark" ? 0.18 : 0.16);
  const s = size * (1 + 0.15 * Math.sin(frame / 40));
  return (
    <AbsoluteFill style={{ background: t.colors.bg }}>
      <AbsoluteFill
        style={{
          backgroundImage: `radial-gradient(${col} ${s}px, transparent ${s + 0.6}px)`,
          backgroundSize: `${gap}px ${gap}px`,
          backgroundPosition: `${(frame * 0.2) % gap}px 0px`,
          maskImage: fade ? "radial-gradient(ellipse 70% 65% at 50% 50%, black 25%, transparent 100%)" : undefined,
          WebkitMaskImage: fade ? "radial-gradient(ellipse 70% 65% at 50% 50%, black 25%, transparent 100%)" : undefined,
        }}
      />
    </AbsoluteFill>
  );
};

/** Animated film grain overlay (SVG turbulence). Put it above other layers. */
export const NoiseGrain: React.FC<{ opacity?: number; animated?: boolean }> = ({ opacity, animated = true }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const seed = animated ? Math.floor(frame / 2) % 12 : 1;
  const o = opacity ?? (t.mode === "dark" ? 0.09 : 0.07);
  return (
    <AbsoluteFill style={{ opacity: o, mixBlendMode: t.mode === "dark" ? "screen" : "multiply", pointerEvents: "none" }}>
      <svg width="100%" height="100%">
        <filter id={`grain-${seed}`}>
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed={seed} stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter={`url(#grain-${seed})`} />
      </svg>
    </AbsoluteFill>
  );
};

/** Soft light pool; `x`/`y` in % can be animated by the caller. */
export const Spotlight: React.FC<{ x?: number; y?: number; size?: number; color?: string; intensity?: number }> = ({
  x = 50,
  y = 40,
  size = 60,
  color,
  intensity,
}) => {
  const t = useTheme();
  const c = color ?? (t.mode === "dark" ? t.colors.primary : "#ffffff");
  const i = intensity ?? (t.mode === "dark" ? 0.28 : 0.9);
  return (
    <AbsoluteFill
      style={{ background: `radial-gradient(${size}% ${size}% at ${x}% ${y}%, ${alpha(c, i)} 0%, ${alpha(c, 0)} 70%)`, pointerEvents: "none" }}
    />
  );
};

export const Vignette: React.FC<{ strength?: number }> = ({ strength }) => {
  const t = useTheme();
  const s = strength ?? (t.mode === "dark" ? 0.55 : 0.12);
  return <AbsoluteFill style={{ background: `radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,${s}) 100%)`, pointerEvents: "none" }} />;
};

/** The brand background from config (`brand.background`). The kit draws it behind every scene. */
export const Background: React.FC<{ style?: BackgroundStyle }> = ({ style }) => {
  const t = useTheme();
  const b = t.background;
  const s = style ?? b.style;
  const frame = useCurrentFrame();
  let base: React.ReactNode;
  switch (s) {
    case "solid":
      base = <SolidBg />;
      break;
    case "mesh":
      base = <MeshBg colors={b.colors} />;
      break;
    case "grid":
      base = (
        <>
          <GridBg />
          <Spotlight y={35} size={55} intensity={t.mode === "dark" ? 0.16 : 0.7} />
        </>
      );
      break;
    case "dots":
      base = <DotsBg />;
      break;
    case "noise":
      base = (
        <>
          <GradientBg colors={b.colors} />
          <NoiseGrain opacity={t.mode === "dark" ? 0.14 : 0.1} />
        </>
      );
      break;
    case "spotlight":
      base = (
        <>
          <SolidBg />
          <Spotlight x={50 + Math.sin(frame / 80) * 10} y={38} size={65} />
        </>
      );
      break;
    default:
      base = <GradientBg colors={b.colors} />;
  }
  return (
    <AbsoluteFill>
      {base}
      {b.grain && s !== "noise" ? <NoiseGrain /> : null}
      {b.vignette ? <Vignette /> : null}
    </AbsoluteFill>
  );
};
