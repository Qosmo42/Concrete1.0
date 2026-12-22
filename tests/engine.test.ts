import { describe, expect, it } from "vitest";
import { catalogue } from "@/lib/catalogue";
import { recommend } from "@/lib/engine";
import { missingAnswers, tidy, type Answers } from "@/lib/questions";

const base: Answers = {
  age: "a20", look: "neutral", skinType: "combination", concerns: ["spots", "pores"], safety: ["none"], owned: ["none"], budget: "b2000",
  sleepHours: "h7", sleepTime: "t11", water: "g8", exercise: "yes", bathing: "yes", meals: "m3", mealTimes: ["lunch"], makeupOff: "often",
  spfOut: "often", spfIn: "rare", fastFood: "rare", sugar: "rare", spicy: "rare", amCare: "often", pmCare: "often", woodenComb: "no", silkPillow: "no",
  cleanTowel: "yes", touchFace: "no", silkBonnet: "no", supplements: "no", protein: "yes", nutritious: "yes", shave: "never", exfoliate: "weekly", weeklyCare: "no",
};
const run = (x: Partial<Answers>) => recommend({ ...base, ...x });
const offered = (r: ReturnType<typeof recommend>) => [...r.picks.map((p) => p.product), ...r.picks.flatMap((p) => p.swaps.map((s) => s.product)), ...r.optional.map((o) => o.product)];

const ages = ["a12", "a16", "a20", "a31", "a51"] as const, skins = ["dry", "oily", "combination", "normal"] as const;
const budgets = ["b1000", "b2000", "b4000", "any"] as const, safeties = ["none", "pregnant", "prescription", "sensitive", "fragrance", "private"] as const;
const wants = ["acne", "spots", "dullness", "dehydration", "pores", "lines", "barrier", "none"] as const;

describe("catalogue", () => {
  it("has unique ids and sane prices", () => {
    expect(new Set(catalogue.map((p) => p.id)).size).toBe(catalogue.length);
    for (const p of catalogue) { if (p.priceBasis === "unknown") expect(p.price).toBeNull(); else expect(p.price).toBeGreaterThan(100); expect(p.skin.length).toBeGreaterThan(0); }
  });
});

describe("every combination of age, skin, budget, safety and concern", () => {
  it("always gives a safe, complete routine within budget", () => {
    let n = 0; const over = new Set<string>();
    for (const age of ages) for (const skinType of skins) for (const budget of budgets) for (const s of safeties) for (const w of wants) {
      const r = run({ age, skinType, budget, safety: [s], concerns: [w] }); n++;
      expect(r.picks.map((p) => p.product.step)).toEqual(expect.arrayContaining(["cleanser", "moisturiser", "sunscreen"]));
      if (r.budget.over) over.add([age, skinType, budget, s].join());
      const all = offered(r), flag = (f: string) => all.some((p) => p.flags.some((x) => x === f));
      const floor = Number(age.slice(1));
      for (const p of all) { expect(p.minAge).toBeLessThanOrEqual(floor); expect(p.skin).toContain(skinType); }
      if (s !== "none" && s !== "fragrance") for (const f of ["retinoid", "acid", "benzoyl"]) expect(flag(f)).toBe(false);
      if (s === "pregnant") expect(flag("tranexamic")).toBe(false);
      if (s === "fragrance" || s === "sensitive") expect(flag("fragrance")).toBe(false);
      const cap = r.budget.cap;
      if (cap && !r.budget.over) for (const p of r.picks) for (const x of p.swaps) if (x.kind === "upgrade") expect(r.budget.total + x.difference).toBeLessThanOrEqual(cap);
      expect(r.routine.am.at(-1)?.step).toBe("sunscreen");
    }
    expect(n).toBe(3840);
    expect([...over]).toEqual([]);
  });
});

describe("rules", () => {
  it("gives children three gentle basics and nothing stronger", () => {
    const r = run({ age: "a5" });
    expect(r.kid).toBe(true);
    expect(r.picks.map((p) => p.product.step)).toEqual(["cleanser", "moisturiser", "sunscreen"]);
    const all = r.picks.flatMap((p) => [p.product, ...p.swaps.map((s) => s.product)]);
    for (const p of all) { expect(p.kids).toBeTruthy(); expect(p.flags.filter((f) => f !== "fragrance")).toEqual([]); }
    for (const p of r.picks) expect(p.product.flags).toEqual([]); // the lead picks are fragrance-free
    for (const p of all.filter((x) => x.step === "sunscreen")) expect(p.ingredients.map((i) => i.name).join()).toMatch(/Zinc oxide/);
    expect(r.budget.total).toBe(r.picks.reduce((t, p) => t + p.product.price!, 0));
    expect(r.routine.am.at(-1)?.step).toBe("sunscreen");
  });
  it("keeps kids-only products out of everyone else's routine", () => {
    for (const age of ages) expect(offered(run({ age })).filter((p) => p.kids === "only")).toEqual([]);
  });
  it("does not change products by look", () => {
    const ids = (look: Answers["look"]) => run({ look }).picks.map((p) => p.product.id);
    expect(ids("soft")).toEqual(ids("structured")); expect(ids("soft")).toEqual(ids("neutral"));
  });
  it("skips what is already owned, down to nothing to buy", () => {
    expect(run({ owned: ["sunscreen"] }).picks.some((p) => p.product.step === "sunscreen")).toBe(false);
    const r = run({ owned: ["cleanser", "moisturiser", "sunscreen"], concerns: ["none"] });
    expect(r.picks).toEqual([]); expect(r.verdict.kind).toBe("none"); expect(r.routine.am).toHaveLength(3);
  });
  it("gives beginners three steps and saves the serum for later", () => {
    const r = run({ amCare: "never", pmCare: "rare" });
    expect(r.picks).toHaveLength(3); expect(r.optional[0].product.step).toBe("treatment");
  });
  it("drops acids for daily exfoliators", () => {
    expect(offered(run({ concerns: ["acne"], skinType: "oily", exfoliate: "everyday" })).some((p) => p.flags.includes("acid"))).toBe(false);
  });
  it("never doubles up strong ingredients", () => {
    for (const skinType of skins) for (const budget of budgets) {
      const r = run({ concerns: ["acne", "lines", "pores"], skinType, budget });
      expect(r.picks.filter((p) => p.product.flags.some((f) => f !== "fragrance" && f !== "tranexamic")).length).toBeLessThanOrEqual(1);
    }
  });
  it("spends more only when allowed", () => {
    const t = budgets.slice(0, 3).map((budget) => run({ budget }).budget.total);
    expect(t[0]).toBeLessThanOrEqual(1000); expect(t[1]).toBeLessThanOrEqual(2000); expect(t[2]).toBeLessThanOrEqual(4000);
  });
});

describe("questionnaire", () => {
  it("accepts complete answers and reports gaps", () => {
    expect(missingAnswers(base)).toEqual([]);
    const { water, ...rest } = base; void water;
    expect(missingAnswers(rest)).toEqual(["water"]);
  });
  it("removes answers that no longer apply after changing age", () => {
    const t = tidy({ ...base, age: "a12", concerns: ["lines", "acne"], safety: ["pregnant"], shave: "weekly" });
    expect(t.concerns).toEqual(["acne"]); expect(t.safety).toBeUndefined(); expect(t.shave).toBeUndefined();
    expect(tidy({ ...base, age: "a5" }).budget).toBeUndefined();
  });
});
