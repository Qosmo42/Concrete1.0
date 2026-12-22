import { useMemo } from "react";
import {
  simulateEulerCustomDt,
  simulateRK4,
  solveFinalSizeBisection,
} from "../engine/analysis";
import { DEFAULT_PARAMS, simulateEuler } from "../engine/seir";

export function MethodPage() {
  const checks = useMemo(() => {
    const base = simulateEuler(DEFAULT_PARAMS, false);
    const zBis = solveFinalSizeBisection(base.r0);
    const rk4 = simulateRK4(DEFAULT_PARAMS, 0.05);
    const dtTable = [1, 0.5, 0.1, 0.05].map((dt) =>
      simulateEulerCustomDt(DEFAULT_PARAMS, dt)
    );
    const rkDiffPct = (Math.abs(base.peakI - rk4.peakI) / rk4.peakI) * 100;
    const fsDiffPct = Math.abs(zBis * 100 - base.attackRate * 100);

    return {
      base,
      zBis,
      rk4,
      dtTable,
      rkDiffPct,
      fsDiffPct,
      passConservation: base.maxDrift < 1e-9,
      passFinalSize: fsDiffPct < 0.25,
      passRk4: rkDiffPct < 0.5,
    };
  }, []);

  return (
    <div className="max-w-4xl mx-auto px-5 sm:px-8 py-12 lg:py-20">
      <p className="font-mono text-xs uppercase tracking-[0.14em] text-ink-soft">
        Method &amp; Validation
      </p>
      <h1 className="mt-3 font-serif text-4xl sm:text-5xl font-semibold leading-[1.06] text-ink">
        Transparent equations, audited four ways live in your browser.
      </h1>
      <p className="mt-5 text-lg text-ink-muted leading-relaxed">
        If a health officer is going to act on a day-85 warning, the maths underneath
        it has to be simple enough to inspect and exact enough to trust.
      </p>

      {/* 01 Equations with plain-English lines */}
      <section className="mt-14 pt-8 border-t border-rule-strong">
        <p className="font-mono text-xs uppercase tracking-[0.12em] text-ink-soft">
          01 / Governing equations
        </p>
        <h2 className="mt-2 font-serif text-3xl font-semibold text-ink">
          SEIR + hospital bed compartment
        </h2>

        <div className="mt-6 bg-paper-warm border-l-2 border-ink p-5 sm:p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-1 sm:gap-4 items-baseline">
            <code className="sm:col-span-5 font-mono text-sm font-semibold text-ink">dS/dt = &minus;&beta;&middot;S&middot;I/N</code>
            <span className="sm:col-span-7 text-xs text-ink-muted">Healthy people catch the infection at a rate driven by contact between S and I.</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-1 sm:gap-4 items-baseline">
            <code className="sm:col-span-5 font-mono text-sm font-semibold text-ink">dE/dt = &beta;&middot;S&middot;I/N &minus; &sigma;&middot;E</code>
            <span className="sm:col-span-7 text-xs text-ink-muted">Newly infected people enter the latent stage (~5.2 days) before spreading it.</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-1 sm:gap-4 items-baseline">
            <code className="sm:col-span-5 font-mono text-sm font-semibold text-ink">dI/dt = &sigma;&middot;E &minus; &gamma;&middot;I</code>
            <span className="sm:col-span-7 text-xs text-ink-muted">People become infectious for ~7 days, then recover and stop transmitting.</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-1 sm:gap-4 items-baseline">
            <code className="sm:col-span-5 font-mono text-sm font-semibold text-ink">dR/dt = &gamma;&middot;I</code>
            <span className="sm:col-span-7 text-xs text-ink-muted">Recovered people remain immune inside this single-wave horizon.</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-1 sm:gap-4 items-baseline pt-2 border-t border-rule">
            <code className="sm:col-span-5 font-mono text-sm font-semibold text-signal">dH/dt = 0.04&middot;&sigma;&middot;E &minus; H/8</code>
            <span className="sm:col-span-7 text-xs text-ink-muted">4% of people progressing into I need a hospital bed; mean stay is 8 days.</span>
          </div>
        </div>

        <p className="mt-4 font-mono text-xs text-ink-soft leading-relaxed">
          Solver: Forward Euler, dt = 0.1 day, 300 days (3,000 steps). Defaults: N = 100,000;
          E₀ = 20; I₀ = 10; β = 0.30; σ = 1/5.2; γ = 1/7; R₀ = β/γ = 2.1.
          Optional intervention multiplies β by (1 − effect) from a chosen start day.
        </p>
      </section>

      {/* 02 Allocation */}
      <section className="mt-14 pt-8 border-t border-rule-strong">
        <p className="font-mono text-xs uppercase tracking-[0.12em] text-ink-soft">
          02 / Bed allocation optimisation
        </p>
        <h2 className="mt-2 font-serif text-3xl font-semibold text-ink">
          Fractional knapsack formulation
        </h2>
        <div className="mt-6 bg-paper-warm border-l-2 border-safe p-6 font-mono text-sm sm:text-base leading-loose text-ink overflow-x-auto">
          <div>minimise &nbsp;&Sigma;<sub>r</sub> w<sub>r</sub> &middot; max(D<sub>r</sub> &minus; x<sub>r</sub>, 0)</div>
          <div>subject to &nbsp;&Sigma;<sub>r</sub> x<sub>r</sub> &le; B, &nbsp;&nbsp;0 &le; x<sub>r</sub> &le; D<sub>r</sub></div>
        </div>
        <p className="mt-4 text-sm text-ink-muted leading-relaxed">
          Filling zones in descending order of priority weight (<em>greedy</em>) is provably
          optimal for this continuous knapsack. At peak demand (439 beds) with B = 328, greedy
          gives weighted shortfall <strong className="font-mono text-ink">111</strong> vs{" "}
          <strong className="font-mono text-ink">186</strong> (equal split, 40.6% lower) and{" "}
          <strong className="font-mono text-ink">252</strong> (proportional split).
        </p>
      </section>

      {/* 03 Live validation checks */}
      <section className="mt-14 pt-8 border-t border-rule-strong">
        <p className="font-mono text-xs uppercase tracking-[0.12em] text-ink-soft">
          03 / Live validation checks
        </p>
        <h2 className="mt-2 font-serif text-3xl font-semibold text-ink">
          Computed on load against coded tolerances
        </h2>

        <div className="mt-6 divide-y divide-rule border-t border-b border-rule">
          <div className="py-5 grid grid-cols-1 sm:grid-cols-12 gap-3 items-baseline">
            <p className="sm:col-span-4 font-medium text-ink">(a) Population conservation</p>
            <p className="sm:col-span-6 font-mono text-xs sm:text-sm text-ink-muted">
              max|S+E+I+R&minus;N| = <strong className="text-ink">{checks.base.maxDrift.toExponential(3)}</strong> (tolerance &lt; 1e-9)
            </p>
            <p className={`sm:col-span-2 sm:text-right font-mono text-xs font-semibold uppercase ${checks.passConservation ? "text-safe" : "text-signal"}`}>
              {checks.passConservation ? "✓ Pass" : "✗ Fail"}
            </p>
          </div>
          <div className="py-5 grid grid-cols-1 sm:grid-cols-12 gap-3 items-baseline">
            <p className="sm:col-span-4 font-medium text-ink">(b) Final-size bisection</p>
            <p className="sm:col-span-6 font-mono text-xs sm:text-sm text-ink-muted">
              z = 1&minus;e<sup>&minus;R₀z</sup>: <strong className="text-ink">{(checks.zBis * 100).toFixed(2)}%</strong> vs sim <strong className="text-ink">{(checks.base.attackRate * 100).toFixed(2)}%</strong>
            </p>
            <p className={`sm:col-span-2 sm:text-right font-mono text-xs font-semibold uppercase ${checks.passFinalSize ? "text-safe" : "text-signal"}`}>
              {checks.passFinalSize ? "✓ Pass" : "✗ Fail"}
            </p>
          </div>
          <div className="py-5 grid grid-cols-1 sm:grid-cols-12 gap-3 items-baseline">
            <p className="sm:col-span-4 font-medium text-ink">(c) RK4 (dt=0.05) vs Euler</p>
            <p className="sm:col-span-6 font-mono text-xs sm:text-sm text-ink-muted">
              Peak I: <strong className="text-ink">{Math.round(checks.rk4.peakI).toLocaleString()}</strong> vs <strong className="text-ink">{Math.round(checks.base.peakI).toLocaleString()}</strong> ({checks.rkDiffPct.toFixed(2)}% apart)
            </p>
            <p className={`sm:col-span-2 sm:text-right font-mono text-xs font-semibold uppercase ${checks.passRk4 ? "text-safe" : "text-signal"}`}>
              {checks.passRk4 ? "✓ Pass" : "✗ Fail"}
            </p>
          </div>
        </div>

        {/* (d) Step-size convergence table */}
        <h3 className="mt-8 font-serif text-xl font-semibold text-ink mb-3">
          (d) Step-size convergence study (Forward Euler)
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm font-mono tabular-nums border-collapse">
            <thead>
              <tr className="border-b-2 border-ink text-left">
                <th className="py-2 pr-3 text-[11px] uppercase tracking-wider text-ink-soft">Step dt (days)</th>
                <th className="py-2 px-2 text-[11px] uppercase tracking-wider text-ink-soft text-right">Steps</th>
                <th className="py-2 px-2 text-[11px] uppercase tracking-wider text-ink-soft text-right">Peak I</th>
                <th className="py-2 px-2 text-[11px] uppercase tracking-wider text-ink-soft text-right">Peak day</th>
                <th className="py-2 px-2 text-[11px] uppercase tracking-wider text-ink-soft text-right">Peak beds</th>
                <th className="py-2 pl-2 text-[11px] uppercase tracking-wider text-ink-soft text-right">Max drift</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rule text-xs sm:text-sm">
              {checks.dtTable.map((row) => (
                <tr key={row.dt} className={row.dt === 0.1 ? "bg-safe-soft/60 font-semibold" : ""}>
                  <td className="py-2.5 pr-3">{row.dt}{row.dt === 0.1 ? " (used)" : ""}</td>
                  <td className="py-2.5 px-2 text-right">{Math.round(300 / row.dt).toLocaleString()}</td>
                  <td className="py-2.5 px-2 text-right">{Math.round(row.peakI).toLocaleString()}</td>
                  <td className="py-2.5 px-2 text-right">{row.peakIDay.toFixed(1)}</td>
                  <td className="py-2.5 px-2 text-right">{Math.round(row.peakH)}</td>
                  <td className="py-2.5 pl-2 text-right text-ink-muted">{row.maxDrift.toExponential(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2.5 text-xs text-ink-muted">
          As dt shrinks from 1 day to 0.05 days, peak infectious converges smoothly toward the RK4 reference ({Math.round(checks.rk4.peakI).toLocaleString()}).
          We use dt = 0.1 day for fast, accurate browser execution.
        </p>
      </section>

      {/* 04 Worked calculation */}
      <section className="mt-14 pt-8 border-t border-rule-strong">
        <p className="font-mono text-xs uppercase tracking-[0.12em] text-ink-soft">
          04 / Worked calculation
        </p>
        <h2 className="mt-2 font-serif text-3xl font-semibold text-ink">
          First Euler step &amp; greedy fill order
        </h2>

        <div className="mt-5 border border-rule-strong bg-paper-warm p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 pb-3 border-b border-rule">
            <h3 className="font-serif text-lg font-semibold text-ink">
              t = 0 &rarr; t = 0.1 day (S₀ = 99,970, E₀ = 20, I₀ = 10, R₀ = 0, H₀ = 0)
            </h3>
          </div>
          <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-6 text-xs sm:text-sm font-mono text-ink leading-relaxed">
            <div className="space-y-1">
              <p>inf &nbsp;= 0.30 &times; 99,970 &times; 10 / 100,000 = <strong>2.9991</strong>/d</p>
              <p>prog = (1 / 5.2) &times; 20 = <strong>3.8462</strong>/d</p>
              <p>rec &nbsp;= (1 / 7) &times; 10 = <strong>1.4286</strong>/d</p>
              <p>dis &nbsp;= 0 / 8 = <strong>0.0000</strong>/d</p>
            </div>
            <div className="space-y-1 md:border-l md:border-rule md:pl-6">
              <p>S(0.1) = <strong>99,969.7001</strong></p>
              <p>E(0.1) = <strong>19.9153</strong> &nbsp;|&nbsp; I(0.1) = <strong>10.2418</strong></p>
              <p>R(0.1) = <strong>0.1429</strong></p>
              <p className="text-signal">H(0.1) = <strong>0.0154</strong></p>
            </div>
          </div>
        </div>

        <p className="mt-4 text-xs text-ink-muted leading-relaxed">
          Greedy peak fill order (438.7 beds, budget B = 328): ICU gets <strong>96.5</strong> (231.5 left) &rarr;
          High-dependency gets <strong>96.5</strong> (135.0 left) &rarr; Isolation gets <strong>79.0</strong> (56.0 left) &rarr;
          General gets <strong>56.0</strong> (110.7 unmet, 0.0 left). Source:{" "}
          <a
            href="https://github.com/Jaswant2007/SurgeWatch/blob/main/src/engine/seir.ts"
            target="_blank"
            rel="noreferrer"
            className="text-ink underline underline-offset-4 decoration-rule-strong hover:decoration-signal font-mono"
          >
            src/engine/seir.ts
          </a>
          .
        </p>
      </section>

      {/* 05 Assumptions & honest limits */}
      <section className="mt-14 pt-8 border-t border-rule-strong">
        <p className="font-mono text-xs uppercase tracking-[0.12em] text-ink-soft">
          05 / Assumptions &amp; honest limits
        </p>
        <ul className="mt-5 space-y-2.5 text-sm text-ink-muted leading-relaxed list-disc pl-5">
          <li><strong className="text-ink">Equal mixing:</strong> no households, workplaces, or commuter networks.</li>
          <li><strong className="text-ink">No age groups or deaths:</strong> severity and stay length are population averages.</li>
          <li><strong className="text-ink">Constant parameters:</strong> outside the step intervention, β, σ, γ, hospital share, and stay are fixed.</li>
          <li><strong className="text-ink">Illustrative values:</strong> zone shares, weights, parameter ranges, and surge costs are placeholders you can edit.</li>
        </ul>
      </section>

      {/* 06 References */}
      <section className="mt-14 pt-8 border-t border-rule-strong">
        <p className="font-mono text-xs uppercase tracking-[0.12em] text-ink-soft">
          06 / References
        </p>
        <ol className="mt-4 space-y-2 text-sm text-ink-muted list-decimal pl-5 leading-relaxed">
          <li>Kermack WO, McKendrick AG. A contribution to the mathematical theory of epidemics. <em>Proc. R. Soc. Lond. A</em> (1927).</li>
          <li>Hethcote HW. The Mathematics of Infectious Diseases. <em>SIAM Review</em> 42(4), 599–653 (2000).</li>
          <li>Lauer SA et al. The Incubation Period of Coronavirus Disease 2019 (COVID-19). <em>Annals of Internal Medicine</em> (2020).</li>
          <li>Grasselli G, Pesenti A, Cecconi M. Critical Care Utilization for the COVID-19 Outbreak in Lombardy, Italy. <em>JAMA</em> (2020).</li>
          <li><em>The Quint</em>, 5 May 2021 — Chennai bed availability (ordinary vs oxygen beds).</li>
          <li>AP / NBC News — Huoshenshan Hospital, Wuhan (Jan–Feb 2020): 1,000 beds in ~10 days.</li>
        </ol>
      </section>
    </div>
  );
}
