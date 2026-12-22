/**
 * VaR backtests for a user-selected date range, computed in the browser.
 *
 * The models are NOT re-run: the daily VaR values and breach dates come from the
 * published JSON (computed in Python). Only the test statistics are recomputed on the
 * chosen sub-period, with the same formulas as backend/risk_engine/backtesting/tests.py.
 * The equivalence with Python is tested in src/test/backtest.test.ts against
 * src/test/golden_backtests.json (written by backend/scripts/backtest_golden.py).
 */
import type { Backtest, Instrument, ModelKey, TestOut } from "../types/dashboard";
import type { Range } from "./filters";

export const SIGNIFICANCE = 0.05;
/** Below this many days the tests have little power; the UI says so. */
export const LOW_POWER_DAYS = 250;

// ---------------------------------------------------------------- chi-squared tail
const LANCZOS = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
  -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];

function lnGamma(z: number): number {
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - lnGamma(1 - z);
  z -= 1;
  let x = LANCZOS[0];
  for (let i = 1; i < 9; i++) x += LANCZOS[i] / (z + i);
  const t = z + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}

/** Regularised upper incomplete gamma Q(a, x) (series / Lentz continued fraction). */
export function gammaQ(a: number, x: number): number {
  if (x <= 0) return 1;
  if (!Number.isFinite(x)) return 0;
  const EPS = 1e-15, FPMIN = 1e-300;
  const front = Math.exp(-x + a * Math.log(x) - lnGamma(a));
  if (x < a + 1) {
    let ap = a, del = 1 / a, sum = del;
    for (let n = 0; n < 1000; n++) {
      ap += 1; del *= x / ap; sum += del;
      if (Math.abs(del) < Math.abs(sum) * EPS) break;
    }
    return 1 - sum * front;
  }
  let b = x + 1 - a, c = 1 / FPMIN, d = 1 / b, h = d;
  for (let i = 1; i < 1000; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = b + an / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return front * h;
}

/** P(X > x) for X ~ chi-squared(df). */
export function chi2Sf(x: number, df: number): number {
  return gammaQ(df / 2, x / 2);
}

// ---------------------------------------------------------------- tests
function test(name: string, nullHyp: string, statistic: number, df: number): TestOut {
  const p = chi2Sf(statistic, df);
  return { name, null_hypothesis: nullHyp, statistic, df, p_value: p, significance: SIGNIFICANCE, passed: p > SIGNIFICANCE };
}

const fmtG = (p: number) => String(Number(p.toPrecision(6)));

export function kupiec(breach: boolean[], p: number): TestOut {
  const T = breach.length, x = breach.filter(Boolean).length, pi = x / T;
  const ll0 = (T - x) * Math.log(1 - p) + x * Math.log(p);
  const ll1 = (pi < 1 ? (T - x) * Math.log(1 - pi) : 0) + (x > 0 ? x * Math.log(pi) : 0);
  return test("Kupiec POF", `breach probability = ${fmtG(p)}`, -2 * (ll0 - ll1), 1);
}

export function transitionCounts(breach: boolean[]): [number, number, number, number] {
  let n00 = 0, n01 = 0, n10 = 0, n11 = 0;
  for (let i = 1; i < breach.length; i++) {
    const a = breach[i - 1], b = breach[i];
    if (!a && !b) n00++; else if (!a && b) n01++; else if (a && !b) n10++; else n11++;
  }
  return [n00, n01, n10, n11];
}

function ll(p: number, zeros: number, ones: number): number {
  let out = 0;
  if (zeros) out += p < 1 ? zeros * Math.log(1 - p) : -Infinity;
  if (ones) out += p > 0 ? ones * Math.log(p) : -Infinity;
  return out;
}

export function christoffersen(breach: boolean[]): TestOut {
  const [n00, n01, n10, n11] = transitionCounts(breach);
  const pi0 = n00 + n01 ? n01 / (n00 + n01) : 0;
  const pi1 = n10 + n11 ? n11 / (n10 + n11) : 0;
  const pi = (n01 + n11) / (n00 + n01 + n10 + n11);
  const lr = -2 * (ll(pi, n00 + n10, n01 + n11) - (ll(pi0, n00, n01) + ll(pi1, n10, n11)));
  return test("Christoffersen independence", "breaches are serially independent", lr, 1);
}

export function conditionalCoverage(breach: boolean[], p: number): TestOut {
  const lr = kupiec(breach, p).statistic + christoffersen(breach).statistic;
  return test("Christoffersen conditional coverage", `correct coverage (${fmtG(p)}) and independence`, lr, 2);
}

/** Same wording as build.interpret() in the backend. */
export function interpret(b: Pick<Backtest, "level" | "breach_rate_pct" | "kupiec" | "christoffersen">): string {
  const exp = 100 * (1 - b.level);
  const k = b.kupiec, c = b.christoffersen;
  const cov = k.passed ? "coverage consistent with the VaR level"
    : b.breach_rate_pct > exp ? "too many breaches: coverage rejected" : "too few breaches: VaR conservative, coverage rejected";
  const ind = c.passed ? "no evidence of breach clustering" : "breaches cluster: independence rejected";
  return `Breach rate ${b.breach_rate_pct.toFixed(2)}% vs ${exp.toFixed(0)}% expected; ${cov} (Kupiec p = ${k.p_value.toFixed(3)}); ` +
    `${ind} (Christoffersen p = ${c.p_value.toFixed(3)}).`;
}

// ---------------------------------------------------------------- from the published series
/**
 * Breach indicator for every day in ``range`` that has a published VaR for the model and a
 * return. A day breaches when it is one of the published breach dates (``ret < -VaR``).
 */
export function breachSeries(inst: Instrument, model: ModelKey, level: number, range: Range): boolean[] {
  const s = inst.series;
  const v = (level === 0.99 ? s.var99_pct : s.var95_pct)[model];
  const hits = new Set((level === 0.99 ? s.breach_dates_99 : s.breach_dates_95)[model]);
  const out: boolean[] = [];
  s.dates.forEach((d, i) => {
    if (d < range.start || d > range.end) return;
    if (v[i] === null || s.ret_pct[i] === null) return;
    out.push(hits.has(d));
  });
  return out;
}

/** Full backtest for a date range, shaped like the published Backtest. Null when fewer than 2 days. */
export function backtestRange(inst: Instrument, model: ModelKey, level: number, range: Range): Backtest | null {
  const b = breachSeries(inst, model, level, range);
  if (b.length < 2) return null;
  const p = 1 - level;
  const x = b.filter(Boolean).length;
  const kp = kupiec(b, p), ch = christoffersen(b);
  const partial = {
    model, level, days: b.length, expected_breaches: b.length * p, breaches: x, breach_rate_pct: (100 * x) / b.length,
    kupiec: kp, christoffersen: ch, conditional_coverage: conditionalCoverage(b, p), pass_both: kp.passed && ch.passed,
  };
  return { ...partial, interpretation: interpret(partial) };
}

/** True when the range covers the whole out-of-sample period (the published backtest applies). */
export function coversOos(range: Range, oosStart: string, oosEnd: string): boolean {
  return range.start <= oosStart && range.end >= oosEnd;
}
