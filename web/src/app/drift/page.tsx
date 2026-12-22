"use client";

import { useEffect, useState } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Chip, Offline, PageHeader, Panel, Reading, type Tone } from "@/components/ui";
import { getJSON, type DriftReport, type Summary } from "@/lib/api";
import { FRAUD_LABEL, pct, simClock } from "@/lib/format";

const tone = (s: string): Tone => (s === "drift" || s === "violated" ? "bad" : s === "watch" ? "review" : s === "insufficient" ? "neutral" : "ok");
const word = (s: string) => ({ drift: "Drift", violated: "Violated", watch: "Watch", insufficient: "Too few", ok: "Stable", stable: "Stable" } as Record<string, string>)[s] ?? s;

/** Is today's traffic still the world the model was trained on? */
export default function DriftPage() {
  const [d, setD] = useState<DriftReport | null>(null);
  const [s, setS] = useState<Summary | null>(null);
  const [offline, setOffline] = useState(false);
  const [history, setHistory] = useState<{ t: number; psi: number }[]>([]);

  useEffect(() => {
    const load = () => Promise.all([getJSON<DriftReport>("/api/drift"), getJSON<Summary>("/api/live/summary")])
      .then(([dr, sum]) => {
        setD(dr); setS(sum); setOffline(false);
        setHistory((h) => [...h, { t: Date.now(), psi: dr.score_psi ?? 0 }].slice(-90));
      }).catch(() => setOffline(true));
    load();
    const iv = setInterval(load, 3000);
    return () => clearInterval(iv);
  }, []);

  const drifting = d?.features.filter((f) => f.status === "drift").length ?? 0;
  const watching = d?.features.filter((f) => f.status === "watch").length ?? 0;
  const novel = s?.attacks.filter((a) => a.novel) ?? [];
  const W = 420, H = 120;
  const maxPsi = Math.max(0.3, ...history.map((h) => h.psi));
  const yy = (v: number) => H - (v / maxPsi) * (H - 8);
  const line = history.map((h, i) => `${i ? "L" : "M"}${((i / Math.max(1, history.length - 1)) * W).toFixed(1)},${yy(h.psi).toFixed(1)}`).join(" ");

  return (
    <>
      <PageHeader title="Drift and guarantees" subtitle="Is today's traffic still the world the model was trained on? Population Stability Index on every feature and on the score, live." />
      {offline && <Offline />}
      {novel.length > 0 && d?.conformal.status === "violated" && (
        <Banner status="error" collapsible={false} title="The guarantee no longer holds"
          description={`A novel attack (${FRAUD_LABEL[novel[novel.length - 1].type]}) started at ${simClock(novel[novel.length - 1].sim_time).t} sim time. Live fraud coverage fell below the conformal target. Retrain with the new labels.`} />
      )}
      <section aria-label="Drift readings" className="panels grid-cols-2 xl:grid-cols-4">
        <Reading label="Score PSI" value={d?.score_psi?.toFixed(3) ?? "0.000"} context={<Chip tone={tone(d?.score_status ?? "insufficient")}>{word(d?.score_status ?? "insufficient")}</Chip>} />
        <Reading label="Features drifting" value={d ? `${drifting}` : "0"} tone={drifting ? "bad" : undefined} context={`${watching} on watch. PSI above 0.25 counts as drift.`} />
        <Reading label="Live fraud coverage" value={pct(d?.conformal.live_fraud_coverage)}
          tone={d?.conformal.status === "violated" ? "bad" : d?.conformal.status === "ok" ? "ok" : undefined}
          context={d ? `target at least ${pct(d.conformal.target_fraud_coverage, 0)}, from ${d.conformal.n_fraud} labelled fraud` : "waiting for labels"} />
        <Reading label="Window" value={d ? d.window.toLocaleString("en-GB") : "0"} context="most recent scored payments" />
      </section>
      <div className="grid gap-6 xl:grid-cols-[1fr_1.1fr]">
        <Panel title="Score PSI over this session" right={<span className="label">amber watch, red drift</span>} bodyClass="flex flex-col gap-4 p-5">
          <svg viewBox={`0 0 ${W} ${H}`} className="h-40 w-full" preserveAspectRatio="none" role="img"
            aria-label={`Score PSI over the session, now ${d?.score_psi?.toFixed(3) ?? "unknown"}`}>
            {[0.1, 0.25].map((t) => <line key={t} x1={0} x2={W} y1={yy(t)} y2={yy(t)}
              stroke={t === 0.25 ? "var(--color-bad)" : "var(--color-accent)"} strokeOpacity={0.6} strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />)}
            <path d={line} fill="none" stroke="var(--color-cool)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
          </svg>
          <p className="text-sm leading-5 text-muted">
            Try it: launch <span className="text-ink">Crypto cash-out</span> from the Live page. The model never saw it in training, so the category mix shifts and fraud coverage drops. That is the signal to retrain.
          </p>
        </Panel>
        <Panel title="Feature stability" right={<span className="label">PSI against training</span>} bodyClass="max-h-[460px] overflow-auto p-0">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-paper-2/90 backdrop-blur">
              <tr className="label border-b border-rule">
                <th scope="col" className="py-2.5 pl-5 text-left font-medium">Feature</th>
                <th scope="col" className="hidden py-2.5 text-left font-medium sm:table-cell">Shift</th>
                <th scope="col" className="py-2.5 text-right font-medium">PSI</th>
                <th scope="col" className="py-2.5 pl-3 pr-5 text-right font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {d?.features.map((f) => (
                <tr key={f.feature} className="border-b border-rule last:border-b-0">
                  <th scope="row" className="py-2 pl-4 text-left font-normal text-ink-2 sm:pl-5">{f.feature.replace(/_/g, " ").replace(/\bcust\b/, "customer").replace(/\bn\b/, "no. of")}</th>
                  <td className="hidden w-[140px] py-2 sm:table-cell">
                    <span className="block h-1.5 overflow-hidden rounded-full bg-paper-3">
                      <span className={`block h-full origin-left rounded-full ${f.status === "drift" ? "bg-bad" : f.status === "watch" ? "bg-accent" : "bg-cool/70"}`}
                        style={{ transform: `scaleX(${Math.min(1, (f.psi ?? 0) / 0.5)})` }} />
                    </span>
                  </td>
                  <td className="measured w-[72px] py-2 text-right text-[13px] text-cool">{f.psi?.toFixed(3) ?? "n/a"}</td>
                  <td className="w-[92px] py-2 pl-3 pr-4 text-right sm:w-[110px] sm:pr-5"><Chip tone={tone(f.status)}>{word(f.status)}</Chip></td>
                </tr>
              ))}
              {!d && <tr><td colSpan={4} className="px-5 py-12 text-center text-muted">Loading the drift report.</td></tr>}
            </tbody>
          </table>
        </Panel>
      </div>
    </>
  );
}
