"use client";

import { useEffect, useState } from "react";
import { Chip, Offline, PageHeader, Panel, Reading, Skeleton } from "@/components/ui";
import { getJSON, type Metrics, type RealBenchmark } from "@/lib/api";
import { FRAUD_LABEL, gbp, num, pct } from "@/lib/format";

const nice = (f: string) => f.replace(/_/g, " ").replace(/\bcust\b/, "customer").replace(/\bcop\b/, "name check");
const TITLE = "Model performance";

/** Offline evaluation on unseen days, against the rules a bank would write by hand. */
export default function ModelPage() {
  const [m, setM] = useState<Metrics | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    let alive = true;
    const load = () => getJSON<Metrics>("/api/metrics").then((x) => { if (alive) { setM(x); setErr(false); } })
      .catch(() => { if (alive) { setErr(true); setTimeout(load, 8000); } });
    load();
    return () => { alive = false; };
  }, []);
  if (!m) return (<>
    <PageHeader title={TITLE} subtitle="Loading the evaluation report." />
    {err && <Offline />}
    <section className="panels grid-cols-2 md:grid-cols-[1.35fr_1fr_1fr]">
      {Array.from({ length: 5 }, (_, i) => <div key={i} className="flex flex-col gap-4 p-5"><Skeleton className="h-3 w-24" /><Skeleton className="h-7 w-28" /></div>)}
    </section>
  </>);

  const v = m.argus_policy, r = m.rules_baseline, all = m.approve_all.cost.total;
  const test = m.data.test, days = test.days[1] - test.days[0];
  const W = 420, H = 260, P = 48;
  const px = (x: number) => P + x * (W - P - 8), py = (y: number) => H - P - y * (H - P - 8);
  const pr = [...m.curves.pr].sort((a, b) => a.recall - b.recall);
  const path = pr.map((p, i) => `${i ? "L" : "M"}${px(p.recall).toFixed(1)},${py(p.precision).toFixed(1)}`).join(" ");
  const costs = [["Approve everything", all, "bg-rule-2"], ["Hand-written rules", r.cost.total, "bg-muted"], ["Argus", v.cost.total, "bg-cool"]] as const;
  const maxCost = Math.max(...costs.map((c) => c[1]));
  const fi = m.feature_importance.slice(0, 10);
  const maxGain = fi[0]?.gain || 1;

  return (
    <>
      <PageHeader title={TITLE}
        subtitle={`LightGBM tuned with Optuna, scored on ${days} days it never saw: ${num(test.rows)} payments, ${num(test.fraud)} of them fraud. Every split is by time, never random.`}
        right={<Chip tone="cool">{m.model.n_trees} trees</Chip>} />

      <section aria-label="Headline readings" className="panels grid-cols-2 md:grid-cols-[1.35fr_1fr_1fr]">
        <div className="col-span-2 md:col-span-1 md:row-span-2">
          <Reading large label={`Saved against hand-written rules, ${days} days`} value={gbp(r.cost.total - v.cost.total, 0)}
            context={`Total cost ${gbp(v.cost.total, 0)} against ${gbp(r.cost.total, 0)} for the rules: missed fraud, analyst reviews and blocked good customers, in pounds.`} />
        </div>
        <Reading label="PR-AUC" value={m.model.pr_auc.toFixed(3)} context={`fraud base rate ${pct(test.fraud / test.rows, 2)}`} />
        <Reading label="ROC-AUC" value={m.model.roc_auc.toFixed(3)} context="how well it ranks fraud above legit" />
        <Reading label="Recall at 1% false positives" value={pct(m.model.recall_at_1pct_fpr)} context={`at 0.1%: ${pct(m.model.recall_at_0_1pct_fpr)}`} />
        <Reading label="Fraud money stopped" value={pct(v.fraud_amount_caught_rate)} tone="ok" context={`rules stop ${pct(r.fraud_amount_caught_rate)}`} />
      </section>

      <div className="grid gap-6 xl:grid-cols-[1.2fr_1fr]">
        <Panel title="Precision against recall" right={<span className="label">test period</span>}>
          <svg viewBox={`0 0 ${W} ${H}`} className="max-h-[340px] w-full" role="img"
            aria-label={`Precision-recall curve. Argus policy: ${pct(v.fraud_caught_rate)} recall at ${pct(v.alert_precision)} precision. Rules: ${pct(r.fraud_caught_rate)} recall at ${pct(r.alert_precision)} precision.`}>
            {[0, 0.25, 0.5, 0.75, 1].map((t) => (
              <g key={t}>
                <line x1={px(0)} x2={px(1)} y1={py(t)} y2={py(t)} stroke="var(--color-rule)" />
                <text x={P - 6} y={py(t) + 4} textAnchor="end" className="measured fill-muted text-[10px]">{t}</text>
                <text x={px(t)} y={H - P + 16} textAnchor="middle" className="measured fill-muted text-[10px]">{t}</text>
              </g>
            ))}
            <text x={px(0.5)} y={H - 4} textAnchor="middle" className="fill-muted text-[11px]">recall: share of fraud flagged</text>
            <text x={9} y={py(0.5)} textAnchor="middle" transform={`rotate(-90 9 ${py(0.5)})`} className="fill-muted text-[11px]">precision</text>
            <path d={path} fill="none" stroke="var(--color-cool)" strokeWidth={2} />
            <circle cx={px(r.fraud_caught_rate)} cy={py(r.alert_precision)} r={5} fill="var(--color-muted)" />
            <text x={px(r.fraud_caught_rate) + 10} y={py(r.alert_precision) + 4} className="fill-ink-2 text-[11px]">hand-written rules</text>
            <circle cx={px(v.fraud_caught_rate)} cy={py(v.alert_precision)} r={6} fill="var(--color-cool)" stroke="var(--color-paper-2)" strokeWidth={2} />
            <text x={px(v.fraud_caught_rate) - 10} y={py(v.alert_precision) - 10} textAnchor="end" className="fill-ink text-[11px]">Argus policy</text>
          </svg>
        </Panel>

        <div className="flex flex-col gap-6">
          <Panel title="Cost over the test period" right={<span className="label">missed fraud, reviews, friction</span>} bodyClass="flex flex-col gap-4 p-5">
            {costs.map(([name, val, c]) => (
              <div key={name} className="flex flex-col gap-1.5">
                <div className="flex justify-between text-sm"><span className="text-ink-2">{name}</span><span className="measured">{gbp(val, 0)}</span></div>
                <span className="block h-2 overflow-hidden rounded-full bg-paper-3"><span className={`block h-full origin-left rounded-full ${c}`} style={{ transform: `scaleX(${val / maxCost})` }} /></span>
              </div>
            ))}
          </Panel>
          <Panel title="Conformal guarantees" right={<Chip tone={m.conformal.test_fraud_auto_approved <= m.conformal.alpha_fraud ? "ok" : "bad"}>Held on test</Chip>} bodyClass="flex flex-col">
            <Guarantee label="Fraud auto-approved" target={m.conformal.alpha_fraud} got={m.conformal.test_fraud_auto_approved} />
            <Guarantee label="Good customers auto-blocked" target={m.conformal.alpha_legit} got={m.conformal.test_legit_auto_blocked} digits={3} />
            <p className="border-t border-rule px-5 py-3 text-sm leading-5 text-muted">
              Thresholds come from class-conditional split conformal prediction on a held-out calibration week:
              review at <span className="measured text-cool">{m.conformal.t_review.toFixed(3)}</span>, block at <span className="measured text-cool">{m.conformal.t_block.toFixed(3)}</span>.
            </p>
          </Panel>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="Caught by attack type" bodyClass="flex flex-col gap-4 p-5">
          {Object.entries(v.by_type).filter(([k]) => k !== "first_party").map(([k, val]) => (
            <div key={k} className="flex flex-col gap-1.5">
              <div className="flex justify-between text-sm">
                <span>{FRAUD_LABEL[k] ?? k}</span>
                <span className="measured"><span className="text-muted">rules {pct(r.by_type[k] ?? 0, 0)}, </span><span className="text-cool">Argus {pct(val, 1)}</span></span>
              </div>
              <span className="relative block h-2 rounded-full bg-paper-3">
                <span className="block h-full origin-left rounded-full bg-cool" style={{ transform: `scaleX(${val})` }} />
                <span className="absolute -top-[3px] h-[14px] w-[2px] bg-ink-2" style={{ left: `${(r.by_type[k] ?? 0) * 100}%` }} />
              </span>
            </div>
          ))}
          <p className="text-sm text-muted">The pale tick marks the hand-written rules. Scams are hardest because the real customer pays from their own phone. First-party disputes stay in the labels as noise: no model sees them coming.</p>
        </Panel>
        <Panel title="What the model relies on" right={<span className="label">total gain</span>} bodyClass="p-0">
          <table className="w-full text-sm">
            <tbody>
              {fi.map((f) => (
                <tr key={f.feature} className="border-b border-rule last:border-b-0">
                  <th scope="row" className="w-[46%] truncate py-2.5 pl-5 text-left font-normal text-ink-2">{nice(f.feature)}</th>
                  <td className="py-2.5 pr-5">
                    <span className="block h-1.5 overflow-hidden rounded-full bg-paper-3"><span className="block h-full origin-left rounded-full bg-cool/80" style={{ transform: `scaleX(${f.gain / maxGain})` }} /></span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      </div>
      {m.real && <RealData r={m.real} />}
    </>
  );
}

/** The same method on real card payments: where it holds, and where two days of data run out. */
function RealData({ r }: { r: RealBenchmark }) {
  const a = r.argus, l = r.logistic_regression, b = r.bootstrap_vs_logistic_regression.pr_auc;
  const conf = r.policy.argus_conformal, test = r.dataset.splits.test;
  const rows: [string, number, number, number][] = [
    ["PR-AUC", a.pr_auc, l.pr_auc, 3], ["ROC-AUC", a.roc_auc, l.roc_auc, 3],
    ["Recall at 1% false positives", a.recall_at_1pct_fpr, l.recall_at_1pct_fpr, 1],
    ["Recall at 0.1% false positives", a.recall_at_0_1pct_fpr, l.recall_at_0_1pct_fpr, 1],
  ];
  return (
    <section aria-labelledby="real-h" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="real-h" className="text-xl font-medium tracking-[-0.02em]">On real card payments</h2>
        <p className="max-w-3xl text-ink-2">
          The same method on {num(r.dataset.payments)} real European card payments ({num(r.dataset.fraud)} fraud) over {r.dataset.hours} hours: the public ULB and Worldline dataset. Split by time and tested on the last {Math.round(test.hours[1] - test.hours[0])} hours ({num(test.rows)} payments, {test.fraud} fraud), against logistic regression, the standard first model for this data.
        </p>
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="Ranking fraud above legit" right={<span className="label">test period</span>} bodyClass="p-0">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-rule text-left text-muted">
              <th className="py-2.5 pl-5 font-medium">Measure</th><th className="py-2.5 text-right font-medium">Argus</th><th className="py-2.5 pr-5 text-right font-medium">Logistic regression</th>
            </tr></thead>
            <tbody>
              {rows.map(([k, x, y, d]) => (
                <tr key={k} className="border-b border-rule last:border-b-0">
                  <th scope="row" className="py-2.5 pl-5 text-left font-normal text-ink-2">{k}</th>
                  <td className="measured py-2.5 text-right text-cool">{d === 3 ? x.toFixed(3) : pct(x, 1)}</td>
                  <td className="measured py-2.5 pr-5 text-right text-ink-2">{d === 3 ? y.toFixed(3) : pct(y, 1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t border-rule px-5 py-3 text-sm text-muted">
            Paired bootstrap on the test period: Argus has the higher PR-AUC in {pct(b.p_argus_better, 0)} of {num(b.n)} resamples, by <span className="measured text-ink-2">{b.mean >= 0 ? "+" : ""}{b.mean.toFixed(3)}</span> on average. The 95% interval, <span className="measured text-ink-2">{b.ci95[0].toFixed(3)} to {b.ci95[1].toFixed(3)}</span>, still touches zero: {test.fraud} fraud cases are too few to call it settled.
          </p>
        </Panel>
        <Panel title="Where two days of data run out" bodyClass="flex flex-col gap-3 p-5 text-sm">
          <p className="text-ink-2">
            The thresholds are fitted on a calibration window that holds only <span className="measured text-ink">{r.conformal.calib_fraud}</span> fraud cases. The guarantee still holds: Argus auto-approved <span className="measured text-ok">{pct(conf.fraud_auto_approved, 1)}</span> of fraud against a <span className="measured">{pct(r.conformal.alpha_fraud, 0)}</span> limit. But keeping that promise with so little evidence costs reviewing <span className="measured text-accent">{pct(conf.review_rate, 0)}</span> of all payments.
          </p>
          <p className="text-ink-2">
            A cheaper line tuned for cost on the same window is unstable the other way: it lands wherever a few dozen cases put it. On the simulated bank the calibration week holds 337 fraud cases and the same policy flags under 1% of payments.
          </p>
          <p className="text-muted">
            The lesson: the model generalises to real data, while the decision layer needs weeks of labelled fraud before its lines can be trusted. A bank adopting Argus would run it in shadow mode first to collect them.
          </p>
        </Panel>
      </div>
    </section>
  );
}

function Guarantee({ label, target, got, digits = 1 }: { label: string; target: number; got: number; digits?: number }) {
  const ok = got <= target;
  return (
    <div className="flex items-center justify-between gap-4 border-b border-rule px-5 py-3 text-sm">
      <span>{label}</span>
      <span className="measured shrink-0 whitespace-nowrap"><span className={ok ? "text-ok" : "text-bad"}>{pct(got, digits)}</span><span className="text-muted"> of {pct(target, digits)} allowed</span></span>
    </div>
  );
}
