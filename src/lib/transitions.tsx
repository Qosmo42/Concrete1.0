import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { ease, rand, ramp, springAt, SPRINGS } from "./anim";
import { alpha, useTheme } from "./theme";
import type { TransitionName } from "./types";

/** Style for a scene that is leaving (p 0 -> 1). */
export const exitStyle = (name: TransitionName, p: number, width: number): React.CSSProperties => {
  switch (name) {
    case "fade":
      return { opacity: 1 - p };
    case "blur":
      return { opacity: 1 - p, filter: `blur(${p * 18}px)`, transform: `scale(${1 + p * 0.04})` };
    case "slide":
      return { transform: `translateX(${-p * width}px)` };
    case "wipe":
      return { transform: `translateX(${-p * width * 0.15}px)`, opacity: 1 - p * 0.4 };
    case "scale-pop":
      return { opacity: 1 - p, transform: `scale(${1 - p * 0.18})`, filter: `blur(${p * 6}px)` };
    case "iris":
      return { transform: `scale(${1 + p * 0.06})`, opacity: 1 - p * 0.5 };
    case "glitch":
      return p < 0.5 ? glitchStyle(p, width) : { opacity: 0 };
    case "whip-pan":
      return { transform: `translateX(${-p * width * 1.2}px)`, filter: `blur(${Math.sin(Math.PI * p) * 36}px)` };
    default:
      return {};
  }
};

/** Style for a scene that is entering (p 0 -> 1). */
export const enterStyle = (name: TransitionName, p: number, width: number, height: number): React.CSSProperties => {
  switch (name) {
    case "fade":
      return { opacity: p };
    case "blur":
      return { opacity: p, filter: `blur(${(1 - p) * 14}px)` };
    case "slide":
      return { transform: `translateX(${(1 - p) * width}px)` };
    case "wipe": {
      const c = `inset(0 0 0 ${(1 - p) * 100}%)`;
      return { clipPath: c, WebkitClipPath: c };
    }
    case "scale-pop":
      return { opacity: Math.min(1, p * 1.5), transform: `scale(${0.82 + 0.18 * p})` };
    case "iris": {
      const r = p * Math.hypot(width, height) * 0.55;
      const c = `circle(${r}px at 50% 50%)`;
      return { clipPath: c, WebkitClipPath: c };
    }
    case "glitch":
      return p >= 0.5 ? glitchStyle(1 - p, width) : { opacity: 0 };
    case "whip-pan":
      return { transform: `translateX(${(1 - p) * width * 1.2}px)`, filter: `blur(${Math.sin(Math.PI * p) * 36}px)` };
    default:
      return {};
  }
};

const glitchStyle = (k: number, width: number): React.CSSProperties => {
  const j = Math.floor(k * 40);
  const dx = (rand(j) - 0.5) * width * 0.06 * (1 - k);
  return {
    transform: `translateX(${dx}px) skewX(${(rand(j + 3) - 0.5) * 12}deg)`,
    filter: `hue-rotate(${rand(j + 7) * 120}deg) saturate(2.2) contrast(1.3)`,
  };
};

/** Coloured edge for the wipe and scanlines for glitch (drawn above the incoming scene). */
export const TransitionOverlay: React.FC<{ name: TransitionName; p: number }> = ({ name, p }) => {
  const t = useTheme();
  const { width, height } = useVideoConfig();
  if (p <= 0 || p >= 1) return null;
  if (name === "wipe") {
    const x = (1 - p) * width;
    return <div style={{ position: "absolute", top: 0, bottom: 0, left: x - 6, width: 12, background: t.colors.primary, boxShadow: `0 0 40px ${alpha(t.colors.primary, 0.8)}` }} />;
  }
  if (name === "glitch") {
    const j = Math.floor(p * 30);
    return (
      <AbsoluteFill style={{ pointerEvents: "none" }}>
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: rand(j * 5 + i) * height,
              height: 6 + rand(j * 7 + i) * 40,
              background: alpha(i % 2 ? t.colors.primary : t.colors.accent, 0.55),
              mixBlendMode: "screen",
              transform: `translateX(${(rand(j + i * 11) - 0.5) * 120}px)`,
            }}
          />
        ))}
      </AbsoluteFill>
    );
  }
  return null;
};

type EnterVariant = "rise" | "fade" | "scale" | "pop" | "blur" | "slide-left" | "slide-right" | "slide-up" | "slide-down" | "flip" | "drop";

/** In-scene entrance for any element. */
export const Enter: React.FC<{ children: React.ReactNode; delay?: number; variant?: EnterVariant; distance?: number; style?: React.CSSProperties; exitAt?: number }> = ({
  children,
  delay = 0,
  variant = "rise",
  distance = 60,
  style,
  exitAt,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = springAt(frame, fps, delay, variant === "pop" || variant === "drop" ? SPRINGS.bouncy : SPRINGS.soft);
  const o = ramp(frame, delay, delay + 8);
  const out = exitAt != null ? ramp(frame, exitAt, exitAt + 10, 0, 1, ease.in) : 0;
  const map: Record<EnterVariant, React.CSSProperties> = {
    rise: { transform: `translateY(${(1 - s) * distance}px)` },
    fade: {},
    scale: { transform: `scale(${0.85 + 0.15 * s})` },
    pop: { transform: `scale(${0.4 + 0.6 * s})` },
    blur: { filter: `blur(${(1 - Math.min(1, s)) * 16}px)`, transform: `scale(${1.06 - 0.06 * s})` },
    "slide-left": { transform: `translateX(${(1 - s) * distance * 2}px)` },
    "slide-right": { transform: `translateX(${-(1 - s) * distance * 2}px)` },
    "slide-up": { transform: `translateY(${(1 - s) * distance * 2}px)` },
    "slide-down": { transform: `translateY(${-(1 - s) * distance * 2}px)` },
    flip: { transform: `perspective(1200px) rotateX(${(1 - s) * 70}deg)`, transformOrigin: "50% 100%" },
    drop: { transform: `translateY(${-(1 - s) * distance * 3}px)` },
  };
  return <div style={{ opacity: o * (1 - out), ...map[variant], ...style }}>{children}</div>;
};

/** Children appear one after another (`step` frames apart) with the same variant. */
export const Stagger: React.FC<{ children: React.ReactNode; delay?: number; step?: number; variant?: EnterVariant; style?: React.CSSProperties; itemStyle?: React.CSSProperties }> = ({
  children,
  delay = 0,
  step = 4,
  variant = "rise",
  style,
  itemStyle,
}) => (
  <div style={style}>
    {React.Children.toArray(children).map((c, i) => (
      <Enter key={i} delay={delay + i * step} variant={variant} style={itemStyle}>
        {c}
      </Enter>
    ))}
  </div>
);

/** Screen-shake wrapper: shakes for `duration` frames from `at`. */
export const Shake: React.FC<{ children: React.ReactNode; at: number; duration?: number; amount?: number }> = ({ children, at, duration = 12, amount = 14 }) => {
  const frame = useCurrentFrame();
  const k = frame >= at && frame < at + duration ? 1 - (frame - at) / duration : 0;
  const x = Math.sin(frame * 2.7) * amount * k;
  const y = Math.cos(frame * 3.3) * amount * 0.4 * k;
  return <div style={{ transform: `translate(${x}px, ${y}px)` }}>{children}</div>;
};

/** Hook form of the scene-transition progress, for custom effects. */
export const useSpringIn = (delay = 0) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return springAt(frame, fps, delay, SPRINGS.soft);
};
