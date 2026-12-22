import type { ModelKey } from "../types/dashboard";

export const MODEL_KEYS: ModelKey[] = ["garch_t", "ewma", "hist21", "hs500"];

export const MODEL_LABEL: Record<ModelKey, string> = {
  garch_t: "GARCH(1,1)-t",
  ewma: "EWMA",
  hist21: "Hist. vol 21d",
  hs500: "Hist. sim. 500d",
};

export const MODEL_ORIGIN: Record<ModelKey, "original" | "new"> = {
  garch_t: "original", ewma: "original", hist21: "new", hs500: "new",
};

/** Short labels for watchlist rule keys (full text comes from the JSON). */
export const RULE_SHORT: Record<string, string> = {
  escalated_to_top_tier: "Into top tier",
  tier_jump_2plus: "Tier +2 or more",
  volatility_up_25pct: "Volatility +25%",
  drawdown_beyond_25pct: "Drawdown < −25%",
};
