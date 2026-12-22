import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { parse } from "yaml";
import { ATTRIBUTES, type Ask, type Attributes, type Bin, type Citation, type Comparison, type Decision, type Municipality } from "../shared/bintruth";

export const QUESTIONS: Record<string, Ask> = {
  soiled: { attribute: "soiled", question_en: "Is it dirty, greasy or not empty?", type: "boolean" },
  has_cap_or_lid: { attribute: "has_cap_or_lid", question_en: "Does it still have its cap or lid?", type: "boolean" },
  glass_color: { attribute: "glass_color", question_en: "What colour is the glass?", type: "choice", options: ["clear", "green", "brown", "unknown"].map(value => ({ value, label_en: value[0].toUpperCase() + value.slice(1) })) },
};
export const STREAMS = new Set(["paper", "plastic", "metal", "glass", "organic", "residual", "mixed", "hazardous", "textile"]);
type Source = { id: string; title: string; url: string; illustrative?: boolean };
type Rule = { item: string; bin: string; when?: Attributes; instruction_en: string; citation: Citation };
export type RuleData = {
  municipality: string; name: string; country: string; language: string; verified: boolean; notice: string;
  bins: Record<string, Omit<Bin, "id">>; sources: Source[]; rules: Rule[];
};
export type MunicipalityRules = {
  data: RuleData; slug: string; name: string; bins: Record<string, Omit<Bin, "id">>;
  sources: Record<string, Source>; byItem: Record<string, Rule[]>;
};
export function normalizeAttributes(attrs: Attributes = {}): Attributes {
  return Object.fromEntries(Object.entries(attrs as Record<string, unknown>).filter(([key, value]) =>
    ATTRIBUTES.includes(key as never) && value !== undefined && value !== null && value !== "" && value !== "unknown" && (typeof value === "boolean" || ["clear", "green", "brown", "unknown"].includes(String(value))),
  )) as Attributes;
}
export function rulesFromData(data: RuleData): MunicipalityRules {
  const byItem: Record<string, Rule[]> = {};
  for (const rule of data.rules) (byItem[rule.item] ??= []).push(rule);
  return { data, slug: data.municipality, name: data.name, bins: data.bins, sources: Object.fromEntries(data.sources.map(source => [source.id, source])), byItem };
}
export function loadRules(directory: string): Record<string, MunicipalityRules> {
  const result: Record<string, MunicipalityRules> = {};
  for (const filename of readdirSync(directory).filter(file => file.endsWith(".yaml")).sort()) {
    const data = parse(readFileSync(join(directory, filename), "utf8")) as RuleData;
    result[data.municipality] = rulesFromData(data);
  }
  return result;
}
function ok(rules: MunicipalityRules, rule: Rule): Decision {
  return { status: "ok", bin: { id: rule.bin, ...rules.bins[rule.bin] }, instruction_en: rule.instruction_en, citation: { ...rule.citation, illustrative: !rules.data.verified }, ask: [] };
}
export function decide(rules: MunicipalityRules, item: string, attributes?: Attributes): Decision {
  const attrs = normalizeAttributes(attributes);
  const possible = (rules.byItem[item] ?? []).filter(rule =>
    !Object.entries(rule.when ?? {}).some(([key, value]) => key in attrs && attrs[key as keyof Attributes] !== value),
  );
  if (!possible.length) return { status: "unknown_rule", bin: null, instruction_en: "This city's rules do not cover this item yet.", citation: null, ask: [] };
  const first = possible[0];
  const missing = Object.keys(first.when ?? {}).filter(key => !(key in attrs));
  if (!missing.length || new Set(possible.map(rule => rule.bin)).size === 1) return ok(rules, first);
  return { status: "need_info", bin: null, instruction_en: "We need one more detail.", citation: null, ask: missing.map(key => QUESTIONS[key]) };
}
export function compare(allRules: Record<string, MunicipalityRules>, item: string, attributes?: Attributes): Comparison[] {
  return Object.values(allRules).map(rules => ({ slug: rules.slug, municipality: rules.slug, name: rules.name, language: rules.data.language, country: rules.data.country, verified: rules.data.verified, notice: rules.data.notice, ...decide(rules, item, attributes) }));
}
export function municipalities(allRules: Record<string, MunicipalityRules>): Municipality[] {
  return Object.values(allRules).map(({ slug, name, data }) => ({ slug, name, language: data.language, country: data.country, verified: data.verified, notice: data.notice }));
}
export function validate(rules: MunicipalityRules, taxonomy: Set<string>, maxQuoteWords = 25): string[] {
  const errors: string[] = [];
  const data = rules.data;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(rules.slug)) errors.push(`${rules.slug}: invalid municipality slug`);
  for (const [id, bin] of Object.entries(rules.bins)) {
    if (!STREAMS.has(bin.stream)) errors.push(`${rules.slug} bin '${id}': invalid stream '${bin.stream}'`);
    for (const field of ["label_en", "label_local"] as const) if (!bin[field]?.trim()) errors.push(`${rules.slug} bin '${id}': missing ${field}`);
    if (!/^#[0-9a-f]{6}$/i.test(bin.color)) errors.push(`${rules.slug} bin '${id}': invalid colour`);
  }
  const seen = new Set<string>();
  for (const [index, rule] of data.rules.entries()) {
    const tag = `${rules.slug} rule #${index + 1} (${rule.item})`;
    if (!taxonomy.has(rule.item)) errors.push(`${tag}: unknown item`);
    if (!rules.bins[rule.bin]) errors.push(`${tag}: unknown bin '${rule.bin}'`);
    const conditions = Object.entries(rule.when ?? {});
    for (const [attribute, value] of conditions) {
      if (!QUESTIONS[attribute]) errors.push(`${tag}: unknown attribute '${attribute}'`);
      const validValues: unknown[] = attribute === "glass_color" ? ["clear", "green", "brown", "unknown"] : [true, false];
      if (!validValues.includes(value)) errors.push(`${tag}: invalid value '${String(value)}' for ${attribute}`);
    }
    const signature = `${rule.item}|${JSON.stringify(Object.entries(rule.when ?? {}).sort())}`;
    if (seen.has(signature)) errors.push(`${tag}: duplicate conditions`);
    seen.add(signature);
    const citation = rule.citation;
    const source = citation?.doc ? rules.sources[citation.doc] : undefined;
    if (!source) errors.push(`${tag}: citation doc missing or not defined`);
    if (!Number.isInteger(citation?.page) || citation.page < 1) errors.push(`${tag}: citation page must be a positive integer`);
    if (!citation?.quote?.trim() || citation.quote.trim().split(/\s+/).length > maxQuoteWords) errors.push(`${tag}: original quote missing or longer than ${maxQuoteWords} words`);
    if (data.language !== "en" && !citation?.quote_en?.trim()) errors.push(`${tag}: quote_en translation is required`);
    if (!rule.instruction_en?.trim()) errors.push(`${tag}: instruction_en is required`);
  }
  const missing = [...taxonomy].filter(item => !rules.byItem[item]);
  if (missing.length) errors.push(`${rules.slug}: no rules for ${missing.join(", ")}`);
  return errors;
}
export const rootDirectory = () => process.env.BIN_TRUTH_ROOT ? resolve(process.env.BIN_TRUTH_ROOT) : resolve(process.cwd());
