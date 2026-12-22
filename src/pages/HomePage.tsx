import { Link } from "react-router-dom";
import { BedsChart } from "../components/charts/BedsChart";
import { DEFAULT_PARAMS, simulateEuler } from "../engine/seir";
import { useCountUp } from "../hooks/useCountUp";

const BASE_SIM = simulateEuler(DEFAULT_PARAMS, false);

const CASES = [
  {
    num: "01",
    place: "Lombardy, Italy · 2020",
    stat: "482",
    statLabel: "COVID ICU patients by 7 March",
    body: "Pre-crisis capacity was roughly 720 ICU beds. Hospitals opened 130 COVID ICU beds in 48 hours once admissions started climbing.",
    source: "Grasselli et al., JAMA 2020",
  },
  {
    num: "02",
    place: "Chennai, India · 5 May 2021",
    stat: "347",
    statLabel: "oxygen beds free of 5,264",
    body: "On the same day, 3,687 ordinary beds sat empty. Total spare beds hide a shortage when the critical bed type runs out first.",
    source: "The Quint, 5 May 2021",
  },
  {
    num: "03",
    place: "Wuhan, China · Jan–Feb 2020",
    stat: "10 days",
    statLabel: "to build 1,000 surge beds",
    body: "Huoshenshan Hospital went up in about 10 days with 1,400 military medics. Even emergency builds need a start date before the cliff.",
    source: "AP / NBC News",
  },
];

export function HomePage() {
  const peakBeds = useCountUp(Math.round(BASE_SIM.peakH));
  const buildDay = useCountUp(Math.round(BASE_SIM.buildByDay ?? 85));
  const pctLower = useCountUp(41);

  return (
    <div>
      {/* Hero — asymmetric newspaper data-desk layout */}
      <section className="max-w-6xl mx-auto px-5 sm:px-8 pt-12 pb-16 lg:pt-20 lg:pb-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-end">
          <div className="lg:col-span-6">
            <p className="font-mono text-xs uppercase tracking-[0.14em] text-signal font-semibold mb-4">
              District Outbreak &amp; Bed Planner · Problem P8
            </p>
            <h1 className="font-serif text-[2.75rem] sm:text-[3.5rem] lg:text-[4.1rem] leading-[1.03] font-semibold text-ink tracking-tight">
              Know the day beds run out.
            </h1>
            <p className="mt-6 text-lg text-ink-muted leading-relaxed max-w-xl">
              SurgeWatch forecasts an outbreak from the first 30 cases, marks the exact
              date hospital demand crosses your bed limit, and tells you how to split
              scarce beds across zones before wards fill up.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-6">
              <Link
                to="/planner"
                className="inline-flex items-center px-6 py-3 bg-ink text-paper text-sm font-medium hover:bg-signal transition-colors"
              >
                Open the planner
              </Link>
              <Link
                to="/why"
                className="text-sm font-medium text-ink underline underline-offset-4 decoration-rule-strong hover:decoration-signal transition-colors"
              >
                Read the three real cases
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6 lg:border-l lg:border-rule lg:pl-10">
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
              <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-soft">
                Baseline · N = 100,000 · R₀ = 2.1
              </span>
              <span className="font-mono text-[11px] font-semibold text-signal">
                Start build day {buildDay}
              </span>
            </div>
            <BedsChart
              sim={BASE_SIM}
              bedLimit={DEFAULT_PARAMS.beds}
              leadTime={DEFAULT_PARAMS.leadTime}
              compact
              animate
              ariaLabel="Animated baseline hospital bed demand exceeding the 328-bed limit on day 95"
            />
          </div>
        </div>

        {/* Three headline figures separated by hairline rules */}
        <div className="mt-14 pt-8 border-t border-rule-strong grid grid-cols-1 sm:grid-cols-3 gap-8">
          <div>
            <p className="font-mono text-3xl sm:text-4xl font-semibold tabular-nums text-ink">
              {peakBeds} beds
            </p>
            <p className="mt-1.5 text-sm text-ink-muted leading-snug">
              Peak hospital demand on day 111. That is 111 beds short of a 328-bed limit.
            </p>
          </div>
          <div className="sm:border-l sm:border-rule sm:pl-8">
            <p className="font-mono text-3xl sm:text-4xl font-semibold tabular-nums text-signal">
              Day {buildDay}
            </p>
            <p className="mt-1.5 text-sm text-ink-muted leading-snug">
              Latest day to begin a 10-day surge build before overload starts on day 95.
            </p>
          </div>
          <div className="sm:border-l sm:border-rule sm:pl-8">
            <p className="font-mono text-3xl sm:text-4xl font-semibold tabular-nums text-safe">
              {pctLower}% lower
            </p>
            <p className="mt-1.5 text-sm text-ink-muted leading-snug">
              Weighted shortfall with greedy priority split (111) vs equal split (186).
            </p>
          </div>
        </div>
      </section>

      {/* Section 01 — Three real cases */}
      <section className="border-t border-rule bg-paper-warm py-16 lg:py-20">
        <div className="max-w-6xl mx-auto px-5 sm:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 mb-12">
            <div className="lg:col-span-4">
              <p className="font-mono text-xs uppercase tracking-[0.14em] text-ink-soft">
                01 / Why this exists
              </p>
              <h2 className="mt-2 font-serif text-3xl sm:text-4xl font-semibold leading-tight text-ink">
                Every hospital failure looked sudden. None of them were.
              </h2>
            </div>
            <div className="lg:col-span-7 lg:col-start-6 flex items-end">
              <p className="text-base text-ink-muted leading-relaxed">
                Three outbreaks from 2020 and 2021 taught the same operational lesson:
                an empty ordinary bed is not an oxygen bed, and building surge capacity
                takes days you do not have once the curve turns vertical.
              </p>
            </div>
          </div>

          <div className="divide-y divide-rule-strong border-t border-b border-rule-strong">
            {CASES.map((item) => (
              <article
                key={item.num}
                className="py-8 grid grid-cols-1 md:grid-cols-12 gap-6 items-baseline"
              >
                <div className="md:col-span-3">
                  <span className="font-mono text-xs text-ink-soft">{item.num}</span>
                  <p className="mt-1 text-sm font-semibold text-ink">{item.place}</p>
                </div>
                <div className="md:col-span-3">
                  <p className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums text-ink">
                    {item.stat}
                  </p>
                  <p className="text-xs text-ink-soft mt-0.5">{item.statLabel}</p>
                </div>
                <div className="md:col-span-6">
                  <p className="text-sm sm:text-base text-ink-muted leading-relaxed">
                    {item.body}
                  </p>
                  <p className="mt-2 font-mono text-[11px] text-ink-soft">
                    Source: {item.source}
                  </p>
                </div>
              </article>
            ))}
          </div>

          <div className="mt-8">
            <Link
              to="/why"
              className="text-sm font-medium text-ink underline underline-offset-4 decoration-rule-strong hover:decoration-signal"
            >
              See what SurgeWatch would have flagged in each case &rarr;
            </Link>
          </div>
        </div>
      </section>

      {/* Section 02 — How it works strip */}
      <section className="max-w-6xl mx-auto px-5 sm:px-8 py-16 lg:py-24">
        <p className="font-mono text-xs uppercase tracking-[0.14em] text-ink-soft">
          02 / How it works
        </p>
        <h2 className="mt-2 font-serif text-3xl sm:text-4xl font-semibold text-ink max-w-2xl">
          One audited engine. Three views for the people in the room.
        </h2>

        <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-10 border-t border-rule pt-8">
          <div>
            <p className="font-mono text-xs text-signal font-semibold">VIEW A</p>
            <h3 className="mt-2 font-serif text-2xl font-semibold text-ink">
              District Officer
            </h3>
            <p className="mt-2 text-sm text-ink-muted leading-relaxed">
              One warning banner with the exact day to start building beds. Three headline
              numbers. One chart. Instant buttons for acting on day 40, 80, or 100.
            </p>
          </div>
          <div className="md:border-l md:border-rule md:pl-10">
            <p className="font-mono text-xs text-safe font-semibold">VIEW B</p>
            <h3 className="mt-2 font-serif text-2xl font-semibold text-ink">
              Hospital Admin
            </h3>
            <p className="mt-2 text-sm text-ink-muted leading-relaxed">
              Zone allocation table for ICU, high-dependency, isolation, and general beds.
              Edit clinical priority weights and watch the optimal split update immediately.
            </p>
          </div>
          <div className="md:border-l md:border-rule md:pl-10">
            <p className="font-mono text-xs text-ink font-semibold">VIEW C</p>
            <h3 className="mt-2 font-serif text-2xl font-semibold text-ink">
              Analyst
            </h3>
            <p className="mt-2 text-sm text-ink-muted leading-relaxed">
              Every parameter slider, both infection and hospital charts, population-drift
              verification check, and a one-click CSV export of all 300 days.
            </p>
          </div>
        </div>

        {/* Bottom CTA */}
        <div className="mt-16 pt-10 border-t border-rule-strong flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.14em] text-ink-soft">
              Ready to test a scenario
            </p>
            <h2 className="mt-2 font-serif text-3xl font-semibold text-ink">
              Share a scenario as a link. Print the plan for the ward.
            </h2>
          </div>
          <Link
            to="/planner"
            className="inline-flex items-center justify-center px-7 py-3.5 bg-ink text-paper text-sm font-medium hover:bg-signal transition-colors shrink-0"
          >
            Launch SurgeWatch Planner
          </Link>
        </div>
      </section>
    </div>
  );
}
