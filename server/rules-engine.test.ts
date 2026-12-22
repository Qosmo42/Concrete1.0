import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { compare, decide, loadRules, normalizeAttributes, rulesFromData, validate, type RuleData } from "./rules-engine";

const root = resolve(import.meta.dirname, "..");
const rules = loadRules(resolve(root, "rules", "municipalities"));
const cases = readFileSync(resolve(root, "rules", "golden_cases.csv"), "utf8").trim().split(/\r?\n/).slice(1).map(line => {
  const [municipality, item, soiled, has_cap_or_lid, glass_color, expected_bin] = line.split(",");
  return { municipality, item, soiled, has_cap_or_lid, glass_color, expected_bin };
});
function attributes(row: (typeof cases)[number]) {
  return normalizeAttributes({
    soiled: row.soiled === "" ? undefined : row.soiled === "true",
    has_cap_or_lid: row.has_cap_or_lid === "" ? undefined : row.has_cap_or_lid === "true",
    glass_color: (row.glass_color || undefined) as never,
  });
}
describe("human-reviewed golden decisions", () => {
  it("covers all 12 classes and three cities", () => {
    expect(Object.keys(rules)).toEqual(["sample-a", "sample-b", "sample-c"]);
    expect(new Set(cases.map(row => row.item)).size).toBe(12);
  });
  it.each(cases)("$municipality / $item → $expected_bin", row => {
    const decision = decide(rules[row.municipality], row.item, attributes(row));
    expect(decision.status).toBe("ok");
    expect(decision.bin?.id).toBe(row.expected_bin);
    expect(decision.citation?.page).toBeGreaterThan(0);
    expect(decision.citation?.quote_en).toBeTruthy();
  });
});
describe("adaptive rule semantics", () => {
  it("asks only the first detail that matters", () => {
    expect(decide(rules["sample-a"], "cardboard", {})).toMatchObject({ status: "need_info", bin: null, ask: [{ attribute: "soiled" }] });
    expect(decide(rules["sample-a"], "plastic_container", {})).toMatchObject({ status: "need_info", ask: [{ attribute: "soiled" }] });
  });
  it("does not ask when known conditions are complete", () => {
    expect(decide(rules["sample-a"], "cardboard", { soiled: true }).bin?.id).toBe("residual");
    expect(decide(rules["sample-a"], "carton_composite", { has_cap_or_lid: false }).bin?.id).toBe("paper");
  });
  it("normalizes empty and unknown filters", () => {
    expect(normalizeAttributes({ soiled: undefined, glass_color: "unknown" })).toEqual({});
    expect(normalizeAttributes({ soiled: false, glass_color: "unknown" })).toEqual({ soiled: false });
  });
  it("returns unknown_rule without inventing a bin", () => {
    expect(decide(rules["sample-a"], "unknown_object", {})).toEqual({ status: "unknown_rule", bin: null, citation: null, instruction_en: "This city's rules do not cover this item yet.", ask: [] });
  });
  it("ignores unknown attribute names rather than trusting arbitrary input", () => {
    expect(normalizeAttributes({ dangerous: "x" } as never)).toEqual({});
  });
  it("shows the same class in different bins across cities", () => {
    const result = compare(rules, "cardboard", { soiled: true });
    expect(result).toHaveLength(3);
    expect(result.map(city => city.bin?.id)).toEqual(["residual", "paper", "residual"]);
  });
  it("does not ask a question when all possible rules lead to the same bin", () => {
    const data: RuleData = {
      municipality: "test-city", name: "Test", country: "XX", language: "en", verified: false, notice: "Test",
      bins: { paper: { stream: "paper", label_local: "Paper", label_en: "Paper", color: "#2563EB" } },
      sources: [{ id: "source", title: "Fixture", url: "", illustrative: true }],
      rules: [
        { item: "paper", bin: "paper", instruction_en: "Sort it.", citation: { doc: "source", page: 1, quote: "Paper.", illustrative: true } },
        { item: "paper", bin: "paper", when: { soiled: true }, instruction_en: "Sort it.", citation: { doc: "source", page: 1, quote: "Paper.", illustrative: true } },
      ],
    };
    expect(decide(rulesFromData(data), "paper", {})).toMatchObject({ status: "ok", bin: { id: "paper" } });
  });
  it("respects a known attribute that contradicts the first rule", () => {
    expect(decide(rules["sample-a"], "paper", { soiled: true }).bin?.id).toBe("residual");
  });
});
describe("rule book validation", () => {
  const taxonomy = new Set(Object.keys(rules["sample-a"].byItem));
  it("accepts the checked-in illustrative YAML", () => {
    for (const rule of Object.values(rules)) expect(validate(rule, taxonomy)).toEqual([]);
  });
  it("flags missing English translation", () => {
    const data = structuredClone(rules["sample-a"].data); data.language = "it"; data.rules[0].citation.quote_en = "";
    expect(validate(rulesFromData(data), taxonomy).join(" ")).toContain("quote_en");
  });
  it("flags a quote over 25 words", () => {
    const data = structuredClone(rules["sample-a"].data); data.rules[0].citation.quote = "one ".repeat(26);
    expect(validate(rulesFromData(data), taxonomy).join(" ")).toContain("longer than 25 words");
  });
  it("flags an undefined source and invalid stream", () => {
    const data = structuredClone(rules["sample-a"].data); data.rules[0].citation.doc = "missing";
    data.bins.paper.stream = "bogus"; const errors = validate(rulesFromData(data), taxonomy).join(" ");
    expect(errors).toContain("citation doc missing"); expect(errors).toContain("invalid stream");
  });
  it("flags duplicate rules, invalid page and missing instruction", () => {
    const data = structuredClone(rules["sample-a"].data);
    data.rules.push(structuredClone(data.rules[0])); data.rules[0].citation.page = 0; data.rules[0].instruction_en = "";
    const errors = validate(rulesFromData(data), taxonomy).join(" ");
    expect(errors).toContain("duplicate conditions"); expect(errors).toContain("positive integer"); expect(errors).toContain("instruction_en");
  });
  it("flags an uncovered class", () => {
    const data = structuredClone(rules["sample-a"].data); data.rules = data.rules.filter(rule => rule.item !== "battery");
    expect(validate(rulesFromData(data), taxonomy).join(" ")).toContain("no rules for battery");
  });
});
