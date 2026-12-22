import { Link } from "react-router-dom";

const STEPS = [
  {
    num: "01",
    title: "Enter city and beds",
    sentence:
      "Set your district population, available bed limit, and surge build lead time in the Analyst or Hospital Admin view.",
    img: "/screenshots/step-01-controls.png",
    alt: "SurgeWatch parameter sliders for population, bed limit, and surge build time",
  },
  {
    num: "02",
    title: "Pick a scenario",
    sentence:
      "Toggle between no action and a 33% transmission cut starting on day 40, day 80, or day 100 to compare intervention timing.",
    img: "/screenshots/step-02-scenarios.png",
    alt: "Scenario preset buttons in the District Officer view",
  },
  {
    num: "03",
    title: "Read the warning date",
    sentence:
      "The banner computes the exact day demand crosses your bed limit and subtracts build time to give one deadline.",
    img: "/screenshots/step-03-banner.png",
    alt: "Action required warning banner showing start opening beds by day 85",
  },
  {
    num: "04",
    title: "Set zone priorities",
    sentence:
      "Adjust weights for ICU, High-dependency, Isolation, and General beds to protect critical care first when beds run short.",
    img: "/screenshots/step-04-allocation.png",
    alt: "Editable zone allocation table comparing priority, equal, and proportional splits",
  },
  {
    num: "05",
    title: "Export the plan",
    sentence:
      "Copy the URL to share your exact scenario, print a clean one-page plan for ward briefing, or download the 300-day CSV.",
    img: "/screenshots/step-05-export.png",
    alt: "Copy scenario link, print plan, and download CSV actions",
  },
];

const DEMO_TIMELINE = [
  { time: "0:00", action: "Open Baseline", note: "Show the day 85 build deadline and the red overload zone (day 95–128)." },
  { time: "0:08", action: "Click Act day 80", note: "Peak drops to 227 beds. Banner flips safe green — zero days over limit." },
  { time: "0:16", action: "Click Act day 100", note: "Too late: peak still hits 398 beds with 20 days of overload." },
  { time: "0:24", action: "Switch to Hospital Admin", note: "Point to 111 vs 186 shortfall (40.6% lower) and raise one zone weight." },
];

export function WorkflowPage() {
  return (
    <div className="max-w-6xl mx-auto px-5 sm:px-8 py-12 lg:py-20">
      <div className="max-w-3xl">
        <p className="font-mono text-xs uppercase tracking-[0.14em] text-ink-soft">
          Workflow
        </p>
        <h1 className="mt-3 font-serif text-4xl sm:text-5xl font-semibold leading-[1.06] text-ink">
          From raw city numbers to a ward-ready plan in five steps.
        </h1>
        <p className="mt-5 text-lg text-ink-muted leading-relaxed">
          No account, no server, no spreadsheet macros. Every step below maps directly
          to a screen inside the Planner.
        </p>
      </div>

      <div className="mt-14 divide-y divide-rule-strong border-t border-b border-rule-strong">
        {STEPS.map((step, idx) => (
          <section
            key={step.num}
            className="py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center"
          >
            <div className={`lg:col-span-5 ${idx % 2 === 1 ? "lg:order-2" : ""}`}>
              <span className="font-mono text-xs text-signal font-semibold">
                STEP {step.num}
              </span>
              <h2 className="mt-2 font-serif text-3xl font-semibold text-ink">
                {step.title}
              </h2>
              <p className="mt-3 text-base text-ink-muted leading-relaxed">
                {step.sentence}
              </p>
            </div>
            <div className={`lg:col-span-7 ${idx % 2 === 1 ? "lg:order-1" : ""}`}>
              <figure className="border border-rule-strong bg-paper-warm p-2">
                <img
                  src={step.img}
                  alt={step.alt}
                  loading="lazy"
                  className="w-full h-auto block"
                />
              </figure>
            </div>
          </section>
        ))}
      </div>

      {/* 30-second demo mini-timeline */}
      <section className="mt-16">
        <p className="font-mono text-xs uppercase tracking-[0.14em] text-ink-soft">
          30-second demo
        </p>
        <h2 className="mt-2 font-serif text-3xl font-semibold text-ink">
          How to present SurgeWatch in half a minute.
        </h2>

        <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 border-t border-rule pt-6">
          {DEMO_TIMELINE.map((t) => (
            <div key={t.time} className="space-y-1.5">
              <p className="font-mono text-sm font-semibold text-signal">{t.time}</p>
              <p className="font-serif text-xl font-semibold text-ink">{t.action}</p>
              <p className="text-sm text-ink-muted leading-relaxed">{t.note}</p>
            </div>
          ))}
        </div>

        <div className="mt-10">
          <Link
            to="/planner"
            className="inline-flex items-center px-6 py-3 bg-ink text-paper text-sm font-medium hover:bg-signal transition-colors"
          >
            Try the workflow live
          </Link>
        </div>
      </section>
    </div>
  );
}
