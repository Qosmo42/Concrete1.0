export const MOTION = "(prefers-reduced-motion: no-preference)";
export const STILL = "(prefers-reduced-motion: reduce)";
export const prefersStill = () => typeof window !== "undefined" && matchMedia(STILL).matches;
