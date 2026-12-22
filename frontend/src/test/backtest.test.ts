import { describe, expect, it } from "vitest";
import { backtestRange, breachSeries, chi2Sf, christoffersen, conditionalCoverage, coversOos, kupiec } from "../lib/backtest";
import type { ModelKey } from "../types/dashboard";
import golden from "./golden_backtests.json";
import { loadFixture } from "./fixture";

const d = loadFixture();

describe("chi-squared tail", () => {
  it("matches known values", () => {
    expect(chi2Sf(3.841458820694124, 1)).toBeCloseTo(0.05, 12);
    expect(chi2Sf(5.991464547107979, 2)).toBeCloseTo(0.05, 12);
    expect(chi2Sf(0, 1)).toBe(1);
    expect(chi2Sf(0.5, 1)).toBeCloseTo(0.4795001221869535, 12);
    expect(chi2Sf(40, 1)).toBeCloseTo(2.5396285894e-10, 18);
  });
});

describe("range backtests reproduce the Python tests", () => {
  it("golden file was generated from the published JSON", () => {
    expect(golden.generated_at_utc).toBe(d.metadata.generated_at_utc);
    expect(golden.cases.length).toBeGreaterThan(100);
  });

  it.each(golden.cases.map((c) => [`${c.instrument} ${c.model} ${c.level} ${c.range.label}`, c] as const))("%s", (_, c) => {
    const inst = d.margin.instruments.find((i) => i.name === c.instrument)!;
    const b = breachSeries(inst, c.model as ModelKey, c.level, c.range);
    expect(b.length).toBe(c.days);
    expect(b.filter(Boolean).length).toBe(c.breaches);
    const p = 1 - c.level;
    for (const [got, want] of [
      [kupiec(b, p), c.kupiec], [christoffersen(b), c.christoffersen], [conditionalCoverage(b, p), c.conditional_coverage],
    ] as const) {
      expect(got.statistic).toBeCloseTo(want[0], 9);
      expect(Math.abs(got.p_value - want[1])).toBeLessThan(1e-9);
    }
  });

  it("over the full out-of-sample period equals every published backtest", () => {
    const full = { start: d.margin.oos_start, end: d.margin.oos_end };
    expect(coversOos(full, d.margin.oos_start, d.margin.oos_end)).toBe(true);
    for (const inst of d.margin.instruments) {
      for (const pub of inst.backtests) {
        const got = backtestRange(inst, pub.model, pub.level, full)!;
        expect(got.days).toBe(pub.days);
        expect(got.breaches).toBe(pub.breaches);
        expect(got.breach_rate_pct).toBeCloseTo(pub.breach_rate_pct, 5);
        expect(got.kupiec.p_value).toBeCloseTo(pub.kupiec.p_value, 5);
        expect(got.christoffersen.p_value).toBeCloseTo(pub.christoffersen.p_value, 5);
        expect(got.pass_both).toBe(pub.pass_both);
        expect(got.interpretation).toBe(pub.interpretation);
      }
    }
  });

  it("returns null, not zeros, when the range has no out-of-sample VaR", () => {
    const inst = d.margin.instruments[0];
    expect(backtestRange(inst, "garch_t", 0.99, { start: "2020-02-17", end: "2020-06-30" })).toBeNull();
  });
});
