import React from "react";
import { AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame } from "remotion";
import { clamp, ease, ramp } from "./anim";
import { alpha, useTheme } from "./theme";

/** URL of a file in demo-video/promo/assets: asset("shot.png") or asset("assets/shot.png"). */
export const asset = (p: string) => staticFile(p.replace(/^\.?\/?/, "").startsWith("assets/") ? p.replace(/^\.?\/?/, "") : `assets/${p.replace(/^\.?\/?/, "")}`);

/** Image with a slow Ken Burns zoom/pan. `src` is an asset path or URL. */
export const KenBurns: React.FC<{
  src: string;
  width?: number | string;
  height?: number | string;
  from?: { scale: number; x: number; y: number };
  to?: { scale: number; x: number; y: number };
  delay?: number;
  duration?: number;
  radius?: number;
  fit?: "cover" | "contain";
  style?: React.CSSProperties;
}> = ({ src, width = "100%", height = "100%", from = { scale: 1.05, x: 0, y: 0 }, to = { scale: 1.18, x: -3, y: -2 }, delay = 0, duration = 150, radius = 0, fit = "cover", style }) => {
  const frame = useCurrentFrame();
  const p = interpolate(frame, [delay, delay + duration], [0, 1], { ...clamp, easing: ease.linear });
  const s = from.scale + (to.scale - from.scale) * p;
  const x = from.x + (to.x - from.x) * p;
  const y = from.y + (to.y - from.y) * p;
  const url = /^(https?:|data:|\/)/.test(src) ? src : asset(src);
  return (
    <div style={{ width, height, overflow: "hidden", borderRadius: radius, position: "relative", ...style }}>
      <Img src={url} style={{ width: "100%", height: "100%", objectFit: fit, transform: `scale(${s}) translate(${x}%, ${y}%)` }} />
    </div>
  );
};

/** Screenshot in a rounded, shadowed frame that rises in. */
export const Screenshot: React.FC<{ src: string; width?: number; height?: number; delay?: number; radius?: number; kenBurns?: boolean; style?: React.CSSProperties }> = ({
  src,
  width = 900,
  height,
  delay = 0,
  radius,
  kenBurns = false,
  style,
}) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const url = /^(https?:|data:|\/)/.test(src) ? src : asset(src);
  const r = radius ?? Math.min(t.radius, 20);
  const o = ramp(frame, delay, delay + 10);
  const y = ramp(frame, delay, delay + 18, 40, 0);
  return (
    <div style={{ width, height, borderRadius: r, overflow: "hidden", boxShadow: t.shadowLg, opacity: o, transform: `translateY(${y}px)`, background: t.colors.surface, ...style }}>
      {kenBurns ? <KenBurns src={src} delay={delay} /> : <Img src={url} style={{ width: "100%", height: height ? "100%" : "auto", objectFit: "cover", display: "block" }} />}
    </div>
  );
};

/** Laptop mockup: screen content as children (or an image `src`). */
export const DeviceMockup: React.FC<{ children?: React.ReactNode; src?: string; width?: number; delay?: number; style?: React.CSSProperties }> = ({ children, src, width = 900, delay = 0, style }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const h = width * 0.62;
  const o = ramp(frame, delay, delay + 10);
  const y = ramp(frame, delay, delay + 20, 50, 0);
  return (
    <div style={{ width: width * 1.14, display: "flex", flexDirection: "column", alignItems: "center", opacity: o, transform: `translateY(${y}px)`, ...style }}>
      <div style={{ width, height: h, background: "#0d0f12", borderRadius: `${width * 0.03}px ${width * 0.03}px 0 0`, padding: width * 0.022, boxShadow: t.shadowLg }}>
        <div style={{ width: "100%", height: "100%", borderRadius: 6, overflow: "hidden", background: t.colors.bg, position: "relative" }}>
          {src ? <Img src={/^(https?:|data:|\/)/.test(src) ? src : asset(src)} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : children}
        </div>
      </div>
      <div style={{ width: width * 1.14, height: width * 0.035, background: "linear-gradient(#d9dce1, #a9adb5)", borderRadius: `0 0 ${width * 0.04}px ${width * 0.04}px`, position: "relative" }}>
        <div style={{ position: "absolute", left: "50%", top: 0, width: width * 0.16, height: width * 0.012, marginLeft: -width * 0.08, background: "#8b9099", borderRadius: "0 0 8px 8px" }} />
      </div>
    </div>
  );
};

export type CameraKey = { at: number; scale?: number; x?: number; y?: number; rotate?: number };

/**
 * Zoom/pan camera over its children. Keys are local frames; x/y are the point (in px from the
 * canvas centre) brought to the centre. Eased between keys.
 */
export const Camera: React.FC<{ keys: CameraKey[]; children: React.ReactNode; style?: React.CSSProperties }> = ({ keys, children, style }) => {
  const frame = useCurrentFrame();
  const ks = [...keys].sort((a, b) => a.at - b.at);
  const val = (k: keyof Omit<CameraKey, "at">, def: number) => {
    if (ks.length === 0) return def;
    if (frame <= ks[0].at) return ks[0][k] ?? def;
    for (let i = 1; i < ks.length; i++) {
      if (frame <= ks[i].at) return ramp(frame, ks[i - 1].at, ks[i].at, ks[i - 1][k] ?? def, ks[i][k] ?? def, ease.inOut);
    }
    return ks[ks.length - 1][k] ?? def;
  };
  const s = val("scale", 1);
  const x = val("x", 0);
  const y = val("y", 0);
  const r = val("rotate", 0);
  return <AbsoluteFill style={{ transform: `scale(${s}) translate(${-x}px, ${-y}px) rotate(${r}deg)`, ...style }}>{children}</AbsoluteFill>;
};

/** Reveal children through a growing shape mask. */
export const MaskReveal: React.FC<{
  children: React.ReactNode;
  shape?: "circle" | "rect" | "diagonal";
  delay?: number;
  duration?: number;
  x?: number;
  y?: number;
  style?: React.CSSProperties;
}> = ({ children, shape = "circle", delay = 0, duration = 20, x = 50, y = 50, style }) => {
  const frame = useCurrentFrame();
  const p = ramp(frame, delay, delay + duration, 0, 1, ease.inOut);
  const clip =
    shape === "circle"
      ? `circle(${p * 80}% at ${x}% ${y}%)`
      : shape === "rect"
        ? `inset(${(1 - p) * 50}% ${(1 - p) * 50}% ${(1 - p) * 50}% ${(1 - p) * 50}% round 24px)`
        : `polygon(0 0, ${p * 200}% 0, ${p * 200 - 100}% 100%, 0 100%)`;
  return <div style={{ clipPath: clip, WebkitClipPath: clip, ...style }}>{children}</div>;
};

/** Dim everything except a circle/rect "spotlight" on a region (px in the parent). */
export const SpotlightMask: React.FC<{ x: number; y: number; w: number; h: number; delay?: number; dim?: number; radius?: number }> = ({ x, y, w, h, delay = 0, dim = 0.6, radius = 20 }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const p = ramp(frame, delay, delay + 12);
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        width: w,
        height: h,
        borderRadius: radius,
        boxShadow: `0 0 0 4000px ${alpha(t.mode === "dark" ? "#000000" : "#0b0d10", dim * p)}, 0 0 0 ${4 * p}px ${alpha(t.colors.primary, p)}`,
        pointerEvents: "none",
        zIndex: 40,
      }}
    />
  );
};
