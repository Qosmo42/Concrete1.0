import { PageHeader } from "@/components/ui";

const PIPE = [
  ["Simulated bank", "6,000 customers with merchants, payees and devices. Four attack playbooks plus label noise."],
  ["Feature engine", "35 streaming features: velocity, device and payee graphs, geography, Confirmation of Payee."],
  ["LightGBM", "Tuned with Optuna on a later week, then isotonic calibration on the week after that."],
  ["Conformal policy", "Class-conditional thresholds turn a score into approve, review or block, with error guarantees."],
  ["Reason codes", "TreeSHAP for every payment, rewritten as plain-language reasons an analyst can act on."],
  ["Monitoring", "PSI drift on every feature and the score, plus live coverage of the guarantee."],
];

const DECISIONS = [
  ["One feature engine for training and serving",
    "The training set is built by replaying history through the exact object the API uses online. There is no train/serve skew, and each feature only sees the past; a unit test checks it."],
  ["Time-based splits, never random",
    "Train, validate, calibrate and test are consecutive periods. Random splits leak future fraud rings into training and inflate every score."],
  ["Beat the rules, not just a metric",
    "Every result is compared with hand-written bank rules and costed in pounds: missed fraud, analyst reviews and blocked good customers."],
  ["Guarantees instead of a magic threshold",
    "Mondrian split-conformal prediction sets the thresholds so at most 10% of fraud is auto-approved and at most 0.2% of good customers are auto-blocked. The test period checks both."],
  ["Realistic, imperfect data",
    "Legit look-alikes (gamers, VPNs, shared tablets, big first-time transfers), stealthy attackers, 6% unreported fraud and friendly-fraud disputes. An earlier 0.998 PR-AUC was rejected as unrealistic."],
  ["A novel attack, held out for drift",
    "Crypto cash-out never appears in training. Launch it live and watch PSI and conformal coverage say the world has changed."],
];

/** How it works: the pipeline as a trail, then the decisions that shaped it. */
export default function HowItWorks() {
  return (
    <>
      <PageHeader title="How it works" subtitle="Supervised learning end to end: from simulated payments to explained, guaranteed decisions in milliseconds." />
      <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <section aria-labelledby="pipe" className="flex flex-col gap-5">
          <h2 id="pipe">The pipeline</h2>
          <ol className="relative flex flex-col gap-6 border-l border-rule-2 pl-6">
            {PIPE.map(([t, d]) => (
              <li key={t} className="relative flex flex-col gap-1">
                <span aria-hidden className="absolute -left-[29px] top-2 size-[9px] rounded-full border border-rule-2 bg-paper" />
                <span className="text-[15px] font-medium text-ink">{t}</span>
                <span className="text-[15px] leading-6 text-muted">{d}</span>
              </li>
            ))}
          </ol>
        </section>
        <section aria-labelledby="dec" className="flex flex-col gap-5">
          <h2 id="dec">Decisions that shaped it</h2>
          <dl className="panels">
            {DECISIONS.map(([t, d]) => (
              <div key={t} className="flex flex-col gap-1.5 px-6 py-5">
                <dt className="text-[15px] font-medium text-ink">{t}</dt>
                <dd className="text-[15px] leading-6 text-muted">{d}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
      <p className="text-sm text-muted">
        Built with Python 3.12, pandas, LightGBM, Optuna, scikit-learn, FastAPI and WebSockets; the site is Next.js 16 with Tailwind 4 and Astryx components, designed in Figma.
        Source on <a className="link text-ink-2" href="https://github.com/iamZaheer01/argus">GitHub</a>.
      </p>
    </>
  );
}
