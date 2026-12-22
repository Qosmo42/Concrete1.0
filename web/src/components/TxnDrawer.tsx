"use client";

import { useEffect, useState } from "react";
import { Drawer } from "@astryxdesign/core/Drawer";
import { getJSON, type Txn } from "@/lib/api";
import { FRAUD_LABEL, gbp, risk, simClock } from "@/lib/format";
import { Button, Chip, DecisionChip, ReasonRow } from "./ui";

const n = (v: unknown) => (typeof v === "number" ? v : null);
const RING = { block: "var(--color-bad)", review: "var(--color-accent)", approve: "var(--color-ok)" } as const;

/** One payment, opened: the score, why, the facts, and the ground truth once it lands. */
export function TxnDrawer({ id, onClose, thresholds }: { id: string | null; onClose: () => void; thresholds?: { review: number; block: number } }) {
  const [loaded, setT] = useState<Txn | null>(null);
  const [failed, setErr] = useState<{ id: string; msg: string } | null>(null);

  useEffect(() => {
    if (!id) return;
    let alive = true;
    const load = () => getJSON<Txn>(`/api/txn/${id}`).then((x) => alive && setT(x)).catch((e) => alive && setErr({ id, msg: String(e.message) }));
    load();
    const iv = setInterval(load, 4000);               // picks up the ground-truth label when it arrives
    return () => { alive = false; clearInterval(iv); };
  }, [id]);

  // Only show what belongs to the payment that is open now.
  const t = loaded && loaded.txn_id === id ? loaded : null;
  const err = failed && failed.id === id && !t ? failed.msg : null;
  const f = t?.features ?? {};
  const max = Math.max(0.01, ...(t?.reasons ?? []).map((r) => r.impact));

  const explain = !t || !thresholds ? "" :
    t.decision === "block" ? `It is above the block line (${thresholds.block.toFixed(2)}): the conformal prediction set is {fraud}, so the payment is stopped.`
    : t.decision === "review" ? `It sits between the review line (${thresholds.review.toFixed(2)}) and the block line (${thresholds.block.toFixed(2)}): too unusual to approve with confidence, not certain enough to block, so the customer gets a step-up check and an analyst looks.`
    : `It is below the review line (${thresholds.review.toFixed(2)}): the conformal set is {legit}, so the payment goes straight through.`;

  const facts: [string, string, boolean?][] = t ? [
    ["Amount", gbp(t.amount, 2)],
    ["Channel", t.channel === "in_store" ? "Card, in store" : t.channel === "online" ? `Card, online, ${t.category.replace(/_/g, " ")}` : "Bank transfer"],
    ...(t.payee_id ? [["Payee", `${t.payee_id}${n(f.payee_account_age_days) != null ? `, account ${f.payee_account_age_days} days old` : ""}`] as [string, string]] : []),
    ...(t.payee_id ? [["Name check", String(f.cop_result ?? "none").replace("_", " "), f.cop_result !== "match"] as [string, string, boolean]] : []),
    ...(t.device_id ? [["Device", `${t.device_id}, ${deviceAge(f.device_known, n(f.device_age_days))}`, f.device_known === 0 || (n(f.device_age_days) ?? 99) < 1] as [string, string, boolean]] : []),
    ["Location", `${t.ip_country ?? "in store"}${n(f.km_from_home) != null ? `, ${Math.round(n(f.km_from_home)!)} km from the usual area` : ""}`],
    ["Payments in the last hour", String(f.cust_txn_1h ?? 0)],
  ] : [];

  return (
    <Drawer isOpen={id != null} onOpenChange={(o) => !o && onClose()} label={`Payment ${id ?? ""}`} width={540} padding={0}
      experimental={{ isFullWidthOnMobile: true }}>
      <div className="flex min-h-full flex-col bg-paper-2 text-ink">
        <header className="flex items-start justify-between gap-4 border-b border-rule px-6 py-5">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 className="measured text-xl font-medium tracking-normal">{id}</h2>
            {t && <span className="measured text-[13px] text-muted">{t.customer_id}, <span className="text-cool">{simClock(t.time).day} {simClock(t.time).t}</span> sim time</span>}
          </div>
          <Button size="sm" label="Close" onClick={onClose} />
        </header>

        {err && <p className="px-6 py-5 text-sm text-accent">This payment has left the live buffer ({err}).</p>}
        {!t && !err && <p className="px-6 py-5 text-sm text-muted">Loading the payment.</p>}

        {t && (
          <div className="flex flex-col gap-7 px-6 py-6">
            <section className="flex items-center gap-5">
              <svg width="88" height="88" viewBox="0 0 88 88" className="shrink-0 -rotate-90" aria-hidden>
                <circle cx="44" cy="44" r="38" fill="none" stroke="var(--color-rule)" strokeWidth="6" />
                <circle cx="44" cy="44" r="38" fill="none" stroke={RING[t.decision]} strokeWidth="6" strokeLinecap="round"
                  strokeDasharray={`${Math.max(0.02, t.risk) * 238.8} 238.8`} />
              </svg>
              <div className="flex min-w-0 flex-col gap-2">
                <div className="flex items-center gap-3">
                  <span className="reading text-[2.5rem] text-cool">{risk(t.risk)}</span>
                  <DecisionChip d={t.decision} />
                </div>
                <p className="text-sm leading-5 text-muted">Calibrated probability of fraud. {explain}</p>
              </div>
            </section>

            <section className="flex flex-col gap-4">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-base font-medium">{t.decision === "approve" ? "Strongest risk signals, outweighed" : "Why Argus flagged it"}</h3>
                <span className="label">TreeSHAP, log-odds</span>
              </div>
              {t.reasons.length ? t.reasons.map((r) => <ReasonRow key={r.feature} r={r} max={max} />)
                : <p className="text-sm text-muted">Nothing pushed the risk up: everything about this payment looks normal for this customer.</p>}
            </section>

            <section className="flex flex-col gap-3">
              <h3 className="text-base font-medium">The payment</h3>
              <dl className="overflow-hidden rounded-card border border-rule">
                {facts.map(([k, v, warn]) => (
                  <div key={k} className="flex justify-between gap-4 border-b border-rule px-4 py-2.5 text-sm last:border-b-0">
                    <dt className="text-muted">{k}</dt>
                    <dd className={`text-right ${warn ? "text-bad" : "text-ink"}`}>{v}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <section className="flex flex-col gap-3">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-base font-medium">Ground truth</h3>
                <span className="label">revealed one sim-hour later</span>
              </div>
              <div className="flex flex-wrap items-center gap-3 rounded-card bg-paper-3 px-4 py-3">
                {!t.label ? <span className="text-sm text-muted">Pending. At a real bank this is a chargeback or a scam report, days later.</span>
                  : t.label.is_fraud ? (<>
                    <Chip tone="bad">Fraud: {FRAUD_LABEL[t.label.fraud_type ?? ""] ?? t.label.fraud_type}</Chip>
                    <span className={`text-sm font-medium ${t.decision !== "approve" ? "text-ok" : "text-bad"}`}>
                      {t.decision !== "approve" ? `Caught, ${gbp(t.amount)} protected` : `Missed, ${gbp(t.amount)} lost`}
                    </span></>)
                  : (<>
                    <Chip tone="ok">Legit</Chip>
                    <span className={`text-sm font-medium ${t.decision === "approve" ? "text-ok" : "text-accent"}`}>
                      {t.decision === "approve" ? "Correctly approved" : t.decision === "review" ? "False alarm: the customer saw a step-up check" : "False positive: a good customer was blocked"}
                    </span></>)}
              </div>
            </section>
          </div>
        )}
      </div>
    </Drawer>
  );
}

/** The device in words, matching the reason texts: hours and days, never "0+ days". */
function deviceAge(known: unknown, days: number | null): string {
  if (known !== 1) return "never seen before";
  if (days == null) return "seen before";
  if (days < 1 / 24) return "first seen less than an hour ago";
  if (days < 1) return "first seen today";
  const d = Math.round(days);
  return `used for ${d} day${d === 1 ? "" : "s"}`;
}
