import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";

export const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export const ease = {
  out: Easing.bezier(0.2, 0, 0, 1),
  inOut: Easing.bezier(0.65, 0, 0.35, 1),
  in: Easing.bezier(0.5, 0, 0.75, 0),
  back: Easing.bezier(0.34, 1.56, 0.64, 1),
  linear: (t: number) => t,
};

/** Eased 0..1 (or from..to) between frames a and b, clamped. */
export const ramp = (frame: number, a: number, b: number, from = 0, to = 1, easing = ease.out) =>
  interpolate(frame, [a, Math.max(a + 0.0001, b)], [from, to], { ...clamp, easing });

export type SpringCfg = { damping?: number; mass?: number; stiffness?: number };
export const SPRINGS = {
  soft: { damping: 20, mass: 0.8, stiffness: 90 },
  snappy: { damping: 14, mass: 0.6, stiffness: 160 },
  bouncy: { damping: 9, mass: 0.7, stiffness: 140 },
  heavy: { damping: 26, mass: 1.3, stiffness: 80 },
} as const;

/** 0 -> 1 spring that starts at `delay` frames (local to the current Sequence). */
export const useSpringAt = (delay = 0, cfg: SpringCfg = SPRINGS.soft) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config: cfg });
};

export const springAt = (frame: number, fps: number, delay = 0, cfg: SpringCfg = SPRINGS.soft) =>
  spring({ frame: frame - delay, fps, config: cfg });

/** Seconds -> frames at the current fps. */
export const useSec = () => {
  const { fps } = useVideoConfig();
  return (s: number) => Math.round(s * fps);
};

/** Deterministic pseudo-random in [0,1) from a seed (stable across renders). */
export const rand = (seed: number) => {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};

/** Delay for item i of a staggered group. */
export const stagger = (i: number, start = 0, step = 4) => start + i * step;
