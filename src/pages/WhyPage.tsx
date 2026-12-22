import { Link } from "react-router-dom";

const CASE_STUDIES = [
  {
    num: "01",
    location: "Lombardy, Italy",
    date: "February–March 2020",
    headline: "ICU demand grew faster than emergency conversion.",
    keyStat: "482 / 720",
    keyLabel: "COVID ICU patients vs pre-crisis total ICU beds",
    whatHappened:
      "Northern Italy entered the first wave with roughly 720 ICU beds across Lombardy. Once severe admissions began compounding, hospitals converted 130 COVID ICU beds in 48 hours. By 7 March 2020, 482 patients needed critical care — leaving very little margin for routine trauma or cardiac surgery.",
    numberMattered:
      "Time between early case detection and the day critical-care demand crossed pre-crisis capacity. Waiting until wards were visibly full turned expansion into a 48-hour scramble.",
    whatSwShows:
      "In the Analyst view, plotting the 33% transmission cut at day 40, day 80, and day 100 makes the delay visible on one chart: acting on day 80 caps peak beds at 227; waiting until day 100 still produces 398 beds and 20 days of overload.",
    source: "Grasselli G, Pesenti A, Cecconi M. Critical Care Utilization for the COVID-19 Outbreak in Lombardy, Italy. JAMA (2020).",
  },
  {
    num: "02",
    location: "Chennai, India",
    date: "5 May 2021",
    headline: "Empty general beds hid a shortage of oxygen beds.",
    keyStat: "347 free",
    keyLabel: "oxygen beds remaining out of 5,264",
    whatHappened:
      "On 5 May 2021, Chennai reported 9,636 ordinary beds with 3,687 still free. On paper, overall bed availability looked manageable. In the same report, oxygen-supported beds stood at 5,264 total with only 347 free — less than 7% headroom.",
    numberMattered:
      "Bed type, not total bed count. An ordinary bed without piped oxygen cannot treat a hypoxic patient, so averaging across bed categories masks an acute bottleneck.",
    whatSwShows:
      "In the Hospital Admin view, SurgeWatch separates demand into ICU (22%, weight 4), High-dependency (22%, weight 3), Isolation (18%, weight 2), and General (38%, weight 1). Greedy priority weighting protects high-acuity zones first and cuts weighted shortfall from 186 (equal split) down to 111.",
    source: "The Quint, 5 May 2021 — Chennai hospital bed status report.",
  },
  {
    num: "03",
    location: "Wuhan, China",
    date: "January–February 2020",
    headline: "Even an extraordinary surge build takes 10 days.",
    keyStat: "~10 days",
    keyLabel: "to open 1,000 beds with 1,400 military medics",
    whatHappened:
      "To absorb escalating demand in early 2020, Wuhan built Huoshenshan Hospital — a 1,000-bed dedicated facility — in roughly 10 days, staffed by 1,400 military medical personnel. It remains one of the fastest hospital builds ever recorded.",
    numberMattered:
      "Lead time. Even with massive emergency mobilisation, new beds do not appear on the day wards hit 100%. The build clock has to start before capacity runs out.",
    whatSwShows:
      "SurgeWatch subtracts your surge build time directly from the overload crossing date. With a 328-bed limit (crossed on day 95) and Wuhan's 10-day benchmark, the warning banner gives one operational deadline: start opening beds by day 85.",
    source: "Associated Press & NBC News coverage of Huoshenshan Hospital (Jan–Feb 2020).",
  },
];

export function WhyPage() {
  return (
    <div className="max-w-6xl mx-auto px-5 sm:px-8 py-12 lg:py-20">
      <div className="max-w-3xl">
        <p className="font-mono text-xs uppercase tracking-[0.14em] text-signal font-semibold">
          The Problem
        </p>
        <h1 className="mt-3 font-serif text-4xl sm:text-5xl font-semibold leading-[1.06] text-ink">
          Three outbreaks. Three numbers that hospitals wished they had seen earlier.
        </h1>
        <p className="mt-5 text-lg text-ink-muted leading-relaxed">
          SurgeWatch did not start with an algorithm. It started by asking what specific
          information would have changed the decisions made in Lombardy, Chennai, and Wuhan.
        </p>
      </div>

      <div className="mt-14 divide-y divide-rule-strong border-t border-b border-rule-strong">
        {CASE_STUDIES.map((cs) => (
          <article key={cs.num} className="py-12 grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-4">
              <p className="font-mono text-xs text-ink-soft">
                {cs.num} / {cs.date}
              </p>
              <h2 className="mt-1 font-serif text-3xl font-semibold text-ink">
                {cs.location}
              </h2>
              <p className="mt-6 font-mono text-3xl sm:text-4xl font-semibold tabular-nums text-signal">
                {cs.keyStat}
              </p>
              <p className="mt-1 text-sm text-ink-muted max-w-xs">{cs.keyLabel}</p>
            </div>

            <div className="lg:col-span-8 space-y-6">
              <h3 className="font-serif text-2xl font-semibold text-ink leading-snug">
                {cs.headline}
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-soft mb-2">
                    What happened
                  </p>
                  <p className="text-sm text-ink-muted leading-relaxed">
                    {cs.whatHappened}
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-soft mb-2">
                    What number mattered
                  </p>
                  <p className="text-sm text-ink-muted leading-relaxed">
                    {cs.numberMattered}
                  </p>
                </div>
              </div>

              <div className="border-l-2 border-safe pl-5 py-1 bg-safe-soft/50 pr-4">
                <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-safe font-semibold mb-1">
                  What SurgeWatch would have shown
                </p>
                <p className="text-sm text-ink leading-relaxed">{cs.whatSwShows}</p>
              </div>

              <p className="font-mono text-[11px] text-ink-soft">Source: {cs.source}</p>
            </div>
          </article>
        ))}
      </div>

      <div className="mt-12 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <p className="text-sm text-ink-muted">
          Next: explore the baseline model and test what happens when you act earlier.
        </p>
        <Link
          to="/planner"
          className="inline-flex items-center px-6 py-3 bg-ink text-paper text-sm font-medium hover:bg-signal transition-colors"
        >
          Open the planner
        </Link>
      </div>
    </div>
  );
}
