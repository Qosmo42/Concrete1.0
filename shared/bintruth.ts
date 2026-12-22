export const ATTRIBUTES = ["soiled", "has_cap_or_lid", "glass_color"] as const;
export type Attribute = (typeof ATTRIBUTES)[number];
export type Attributes = { soiled?: boolean; has_cap_or_lid?: boolean; glass_color?: "clear" | "green" | "brown" | "unknown" };
export type Ask = { attribute: Attribute; question_en: string; type: "boolean" | "choice"; options?: { value: string; label_en: string }[] };
export type Citation = { doc: string; page: number; quote: string; quote_en?: string; source_url?: string; illustrative: boolean };
export type Bin = { id: string; stream: string; label_local: string; label_en: string; color: string };
export type Decision = {
  status: "ok" | "need_info" | "unknown_rule";
  bin: Bin | null;
  instruction_en: string;
  citation: Citation | null;
  ask: Ask[];
};
export type Prediction = { item: string; prob: number };
export type Classification = {
  predictions: Prediction[];
  abstain: boolean;
  tau: number;
  temperature: number;
  model_version: string;
  simulation: boolean;
  calibration: string;
};
export type Municipality = { slug: string; name: string; language: string; country: string; verified: boolean; notice: string };
export type Comparison = Decision & Municipality;
export type ApiError = { error: string; detail: string };
