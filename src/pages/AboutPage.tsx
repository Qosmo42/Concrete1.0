import { Link } from "react-router-dom";

const ROADMAP = [
  {
    phase: "Phase 1 · Now",
    title: "Deterministic district planner",
    body: "Client-side SEIR + hospital engine running in a Web Worker, shareable URL state, role views, optimal zone allocation, CSV export, and print stylesheet.",
  },
  {
    phase: "Phase 2 · Next",
    title: "Fit β directly to real case counts",
    body: "Upload a CSV of daily confirmed cases to estimate the local transmission rate and time-varying Rₜ instead of entering β manually.",
  },
  {
    phase: "Phase 3 · Scale",
    title: "Age groups & live bed registry feeds",
    body: "Stratify severity by age group, add stochastic uncertainty bands, and connect to multi-hospital live bed registry feeds such as Tamil Nadu's 104 helpline centre.",
  },
];

export function AboutPage() {
  return (
    <div className="max-w-4xl mx-auto px-5 sm:px-8 py-12 lg:py-20">
      <p className="font-mono text-xs uppercase tracking-[0.14em] text-ink-soft">
        About
      </p>
      <h1 className="mt-3 font-serif text-4xl sm:text-5xl font-semibold leading-[1.06] text-ink">
        Built for Problem P8, designed to be used offline in a real briefing room.
      </h1>

      <section className="mt-12 pt-8 border-t border-rule-strong grid grid-cols-1 md:grid-cols-12 gap-6">
        <div className="md:col-span-4">
          <p className="font-mono text-xs uppercase tracking-[0.12em] text-ink-soft">
            Problem statement
          </p>
        </div>
        <div className="md:col-span-8">
          <h2 className="font-serif text-2xl font-semibold text-ink">
            P8: Disease Spread and Healthcare Resource Allocation
          </h2>
          <p className="mt-3 text-sm sm:text-base text-ink-muted leading-relaxed">
            Predict how an outbreak spreads, how many hospital beds it needs and when,
            and how to share a limited bed budget across zones. SurgeWatch pairs a fixed,
            audited compartmental model with an allocation solver so technical analysts
            and non-technical decision makers can work from the same numbers.
          </p>
        </div>
      </section>

      <section className="mt-12 pt-8 border-t border-rule-strong grid grid-cols-1 md:grid-cols-12 gap-6">
        <div className="md:col-span-4">
          <p className="font-mono text-xs uppercase tracking-[0.12em] text-ink-soft">
            Team &amp; build
          </p>
        </div>
        <div className="md:col-span-8 space-y-3 text-sm sm:text-base text-ink-muted leading-relaxed">
          <p>
            Built by <strong className="text-ink">Jaswant Y</strong> as a competition
            submission combining applied mathematics, healthcare operations, and
            calm editorial interface design.
          </p>
          <p className="font-mono text-xs text-ink-soft">
            Stack: React 19 · TypeScript · Vite · Tailwind CSS · Web Worker · Hand-written SVG charts
          </p>
          <div className="pt-2 flex flex-wrap gap-5 text-sm">
            <a
              href="https://github.com/Jaswant2007/SurgeWatch"
              target="_blank"
              rel="noreferrer"
              className="text-ink underline underline-offset-4 decoration-rule-strong hover:decoration-signal"
            >
              GitHub repository
            </a>
            <a
              href="/outbreak_prototype.html"
              className="text-ink underline underline-offset-4 decoration-rule-strong hover:decoration-signal"
            >
              Single-file offline prototype
            </a>
          </div>
        </div>
      </section>

      <section className="mt-12 pt-8 border-t border-rule-strong">
        <p className="font-mono text-xs uppercase tracking-[0.12em] text-ink-soft mb-6">
          Roadmap
        </p>
        <div className="divide-y divide-rule border-t border-b border-rule">
          {ROADMAP.map((item) => (
            <div key={item.phase} className="py-6 grid grid-cols-1 md:grid-cols-12 gap-4">
              <p className="md:col-span-3 font-mono text-xs font-semibold text-signal">
                {item.phase}
              </p>
              <div className="md:col-span-9">
                <h3 className="font-serif text-xl font-semibold text-ink">
                  {item.title}
                </h3>
                <p className="mt-1.5 text-sm text-ink-muted leading-relaxed">
                  {item.body}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="mt-12">
        <Link
          to="/planner"
          className="inline-flex items-center px-6 py-3 bg-ink text-paper text-sm font-medium hover:bg-signal transition-colors"
        >
          Open SurgeWatch Planner
        </Link>
      </div>
    </div>
  );
}
