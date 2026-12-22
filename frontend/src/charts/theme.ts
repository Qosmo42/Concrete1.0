import type { ModelKey } from "../types/dashboard";

export type Mode = "light" | "dark";

/** Chart tokens. Categorical slots 1-4 and the tier ramps were validated with the dataviz palette validator. */
export interface ChartTokens {
  mode: Mode;
  surface: string;
  ink: string;
  muted: string;
  grid: string;
  axis: string;
  series: [string, string, string, string];
  neutral: string;
  critical: string;
  tiers: [string, string, string, string]; // ordinal: Tier 1 (lower risk) -> Tier 4 (high risk)
  sequential: string[];
}

export const TOKENS: Record<Mode, ChartTokens> = {
  light: {
    mode: "light", surface: "#ffffff", ink: "#191919", muted: "#666666", grid: "#e7e7e7", axis: "#c2c2c2",
    series: ["#257de0", "#f47230", "#00b894", "#f2a600"], neutral: "#9a9a9a", critical: "#dc3c3d",
    tiers: ["#84b9f3", "#338ced", "#1b64be", "#0e3d7e"],
    sequential: ["#f4f8fe", "#cce3fd", "#84b9f3", "#338ced", "#1b64be", "#0e3d7e"],
  },
  dark: {
    mode: "dark", surface: "#191919", ink: "#efefef", muted: "#9c9c9c", grid: "#303030", axis: "#474747",
    series: ["#338ced", "#e76624", "#00a888", "#d28e05"], neutral: "#6f6f6f", critical: "#eb6263",
    tiers: ["#1757ac", "#257de0", "#6aabf1", "#b6d5f8"],
    sequential: ["#1f2329", "#0f4a96", "#1b64be", "#338ced", "#84b9f3", "#cce3fd"],
  },
};

const MODEL_SLOT: Record<ModelKey, number> = { garch_t: 0, ewma: 1, hist21: 2, hs500: 3 };

/** Colour follows the entity (model), never its rank or the number of visible series. */
export const modelColor = (t: ChartTokens, m: ModelKey) => t.series[MODEL_SLOT[m]];
export const tierColor = (t: ChartTokens, tier: number) => t.tiers[Math.min(Math.max(tier, 1), 4) - 1];
