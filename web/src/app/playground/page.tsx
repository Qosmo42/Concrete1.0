"use client";

import { useEffect, useState } from "react";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { Selector } from "@astryxdesign/core/Selector";
import { Button, DecisionChip, Offline, PageHeader, Panel, ReasonRow } from "@/components/ui";
import { getJSON, postJSON, type Decision, type Reason, type Summary } from "@/lib/api";
import { gbp, risk as fmtRisk } from "@/lib/format";

interface Cust { customer_id: string; history: number; home_country: string | null; devices: string[]; typical_amount: number }
interface Scored { risk: number; decision: Decision; reasons: Reason[]; features: Record<string, number | string | null> }

const PRESETS = {
  scam: { channel: "transfer", amount: 2500, payee: "mule", cop: "no_match", payeeAge: 12, newDevice: false, country: "GB", category: "electronics" },
  normal: { channel: "online", amount: 34, payee: "known", cop: "match", payeeAge: 3000, newDevice: false, country: "GB", category: "grocery" },
  takeover: { channel: "transfer", amount: 1800, payee: "mule", cop: "match", payeeAge: 20, newDevice: true, country: "RO", category: "electronics" },
};

function Seg({ label, options, value, onChange }: { label: string; options: [string, string][]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="label">{label}</span>
      <div className={options.length > 3 ? "hidden sm:block" : undefined}>
        <SegmentedControl label={label} layout="fill" value={value} onChange={onChange}>
          {options.map(([v, l]) => <SegmentedControlItem key={v} value={v} label={l} />)}
        </SegmentedControl>
      </div>
      {/* Four choices do not fit a phone's width as one strip: a menu reads better there. */}
      {options.length > 3 && (
        <div className="sm:hidden">
          <Selector label={label} isLabelHidden value={value} onChange={(v) => v && onChange(v)}
            options={options.map(([v, l]) => ({ value: v, label: l }))} />
        </div>
      )}
    </div>
  );
}

/** Craft one payment for a real simulated customer and see the decision and its reasons. */
export default function Playground() {
  const [custs, setCusts] = useState<Cust[]>([]);
  const [s, setS] = useState<Summary | null>(null);
  const [offline, setOffline] = useState(false);
  const [cid, setCid] = useState("");
  const [f, setF] = useState(PRESETS.scam);
  const [res, setRes] = useState<Scored | null>(null);
  const [ms, setMs] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () => getJSON<Cust[]>("/api/customers/sample?n=8")
      .then((c) => { if (!alive) return; setCusts(c); setCid(c[0]?.customer_id ?? ""); setOffline(false); })
      .catch(() => { if (alive) { setOffline(true); setTimeout(load, 8000); } });
    load();
    getJSON<Summary>("/api/live/summary").then((x) => alive && setS(x)).catch(() => {});
    return () => { alive = false; };
  }, []);

  const cust = custs.find((c) => c.customer_id === cid);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));

  const score = async () => {
    setErr(null);
    const t0 = performance.now();
    try {
      const body = {
        customer_id: cid, channel: f.channel, amount: Number(f.amount),
        category: f.channel === "transfer" ? null : f.category,
        payee_id: f.channel !== "transfer" ? null : f.payee === "mule" ? "MULE" : f.payee === "new" ? `P-new-${Date.now()}` : null,
        payee_account_age_days: f.payeeAge, cop_result: f.cop,
        device_id: f.newDevice ? "D-brand-new" : null, ip_country: f.country,
      };
      const r = await postJSON<Scored>("/api/score", body);
      setMs(performance.now() - t0);
      setRes(r);
    } catch (e) { setErr((e as Error).message); }
  };

  const max = Math.max(0.01, ...(res?.reasons ?? []).map((r) => r.impact));
  const th = s?.thresholds;

  return (
    <>
      <PageHeader title="Playground" subtitle="Build a payment for a real simulated customer and see how Argus decides, and why. Scoring here never changes the customer's history." />
      {offline && <Offline />}
      <div className="grid flex-1 gap-6 xl:grid-cols-[minmax(0,500px)_minmax(0,1fr)]">
        <Panel title="The payment" right={
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" label="Classic scam" onClick={() => setF(PRESETS.scam)} />
            <Button size="sm" variant="ghost" label="Takeover" onClick={() => setF(PRESETS.takeover)} />
            <Button size="sm" variant="ghost" label="Normal" onClick={() => setF(PRESETS.normal)} />
          </div>} bodyClass="flex flex-col gap-5 p-4 sm:p-6">
          <Selector label="Customer" value={cid || undefined} onChange={(v) => v && setCid(v)} placeholder="Loading customers"
            options={custs.map((c) => ({ value: c.customer_id, label: c.customer_id, description: `${c.history} payments, usually about ${gbp(c.typical_amount)}` }))} />
          <Seg label="Channel" value={f.channel} onChange={(v) => set("channel", v)} options={[["in_store", "In store"], ["online", "Online"], ["transfer", "Transfer"]]} />
          <NumberInput label="Amount in pounds" value={f.amount} min={1} onChange={(v) => set("amount", v)} />
          {f.channel === "transfer" ? (<>
            <Seg label="Payee" value={f.payee} onChange={(v) => set("payee", v)} options={[["known", "Known"], ["new", "New"], ["mule", "Mule"]]} />
            {f.payee !== "known" && <>
              <Seg label="Name check (Confirmation of Payee)" value={f.cop} onChange={(v) => set("cop", v)} options={[["match", "Match"], ["close_match", "Close"], ["no_match", "No match"]]} />
              {f.payee === "new"
                ? <NumberInput label="Payee account age in days" value={f.payeeAge} min={0} onChange={(v) => set("payeeAge", v)} />
                : <p className="text-sm leading-5 text-muted">Uses the live mule account that has received money from the most other customers this week, the way fraud rings reuse them.</p>}
            </>}
          </>) : (
            <Seg label="Category" value={f.category} onChange={(v) => set("category", v)}
              options={[["grocery", "Grocery"], ["electronics", "Electronics"], ["gift_cards", "Gift cards"], ["crypto_exchange", "Crypto"]]} />
          )}
          {f.channel !== "in_store" && <>
            <Seg label="Device" value={f.newDevice ? "new" : "usual"} onChange={(v) => set("newDevice", v === "new")} options={[["usual", "Usual"], ["new", "New"]]} />
            <Seg label="Connecting from" value={f.country} onChange={(v) => set("country", v)} options={[["GB", "UK"], ["FR", "France"], ["RO", "Romania"], ["SG", "Singapore"]]} />
          </>}
          <Button variant="primary" label="Score this payment" isDisabled={!cid} clickAction={score} />
        </Panel>

        <Panel title="Argus decides" right={ms != null && <span className="measured text-[13px] text-muted">round trip <span className="text-cool">{ms.toFixed(0)} ms</span></span>} bodyClass="flex flex-col gap-6 p-4 sm:p-6">
          {err && <p className="text-sm text-bad">{err}</p>}
          {!res ? (
            <div className="flex flex-1 flex-col items-start justify-center gap-2 py-10">
              <p className="text-lg text-ink">No payment scored yet.</p>
              <p className="max-w-[46ch] text-muted">Pick a preset or build your own payment, then press Score this payment. The decision, its score and the reasons land here.</p>
            </div>
          ) : (<>
            <div className="flex flex-col gap-4 rounded-card bg-paper-3 p-5">
              <div className="flex items-end gap-4">
                <span className="reading text-[clamp(3rem,6vw,4.5rem)] text-cool">{fmtRisk(res.risk)}</span>
                <span className="pb-2"><DecisionChip d={res.decision} /></span>
              </div>
              {th && (
                <div className="relative h-3" aria-hidden>
                  <span className="absolute left-0 top-1 h-1 rounded-full bg-ok/70" style={{ width: `calc(${th.review * 100}% - 2px)` }} />
                  <span className="absolute top-1 h-1 rounded-full bg-accent" style={{ left: `${th.review * 100}%`, width: `calc(${(th.block - th.review) * 100}% - 2px)` }} />
                  <span className="absolute top-1 h-1 rounded-full bg-bad" style={{ left: `${th.block * 100}%`, right: 0 }} />
                  <span className="absolute top-0 size-3 -translate-x-1/2 rounded-full border-2 border-paper-3 bg-ink" style={{ left: `${res.risk * 100}%` }} />
                </div>
              )}
              {th && <div className="measured flex justify-between gap-3 text-[13px] leading-5 text-muted"><span>approve below {th.review.toFixed(2)}</span><span className="hidden sm:inline">review</span><span className="text-right">block from {th.block.toFixed(2)}</span></div>}
            </div>
            {cust && <p className="text-[15px] leading-6 text-ink-2">
              {cust.customer_id} usually spends about {gbp(cust.typical_amount)}; this is {gbp(Number(f.amount))}
              {res.features.amount_z != null && `, ${Number(res.features.amount_z).toFixed(1)} standard deviations from their normal`}.
            </p>}
            <section className="flex flex-col gap-4">
              <h3 className="text-base font-medium">Top reasons</h3>
              {res.reasons.length ? res.reasons.map((r) => <ReasonRow key={r.feature} r={r} max={max} />)
                : <p className="text-sm text-muted">Nothing raised the risk: this looks like a normal payment for this customer.</p>}
            </section>
          </>)}
        </Panel>
      </div>
    </>
  );
}
