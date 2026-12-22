"use client";

import { useCallback, useState } from "react";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { Feed } from "@/components/Feed";
import { AttackPanel, RiskStream } from "@/components/LivePanels";
import { TxnDrawer } from "@/components/TxnDrawer";
import { Button, Chip, Offline, PageHeader, Panel, Reading } from "@/components/ui";
import { gbp, num, pct, simClock } from "@/lib/format";
import { useLive } from "@/lib/useLive";
import type { Summary } from "@/lib/api";

/** Live monitor: one reading leads, the ledger is the screen. */
export default function LiveMonitor() {
  const [paused, setPaused] = useState(false);
  const [view, setView] = useState("all");
  const [selected, setSelected] = useState<string | null>(null);
  const { txns, summary: s, status, risks } = useLive(paused);
  const close = useCallback(() => setSelected(null), []);
  const shown = view === "alerts" ? txns.filter((t) => t.decision !== "approve") : txns;
  const clock = s ? simClock(s.sim_time) : null;

  return (
    <>
      <PageHeader
        title="Live monitor"
        subtitle="A simulated UK bank streams card and transfer payments. Argus scores each one in milliseconds, explains it, and checks itself when the truth arrives."
        right={<>
          {clock && <span className="measured text-sm text-cool">{clock.day}, {clock.t} sim time</span>}
          {status === "live" ? <Chip tone="ok">Streaming {s?.tps ?? 0} tx/s</Chip>
            : status === "snapshot" ? <Chip tone="review">Recording</Chip>
            : status === "connecting" ? <Chip>Connecting</Chip> : <Chip tone="bad">Offline</Chip>}
        </>}
      />
      {status === "offline" && <Offline />}

      <section aria-label="Headline readings" className="panels grid-cols-2 md:grid-cols-[1.35fr_1fr_1fr]">
        <div className="lead-cell col-span-2 md:col-span-1 md:row-span-2">
          <Reading large label="Fraud money stopped"
            value={s ? gbp(s.fraud_amount_prevented, 0) : "£0"}
            context={s ? `${gbp(s.fraud_amount_missed, 0)} got through. Labels arrive one sim-hour after each payment, like a chargeback would.` : "Waiting for the first labels."} />
        </div>
        <Reading label={`Fraud caught, last ${s?.window_hours ?? 24} h`} value={pct(s?.recall)}
          context={s ? caughtContext(s) : "waiting for labels"} />
        <Reading label="Alert precision" value={pct(s?.alert_precision)}
          context={s?.alert_precision ? `1 in ${(1 / s.alert_precision).toFixed(1)} alerts is real fraud` : "of flagged payments"} />
        <Reading label="Payments scored" value={s ? num(s.totals.txns) : "0"} context="since this stream started" />
        <Reading label="Good customers blocked" value={s ? num(s.legit_blocked) : "0"} context="guaranteed at most 0.2% of legit" />
      </section>

      <div className="flex min-h-[600px] flex-col gap-6 xl:flex-row">
        <Panel title="Ledger" className="min-h-[560px] flex-1" bodyClass="flex flex-col"
          right={<div className="flex items-center gap-2">
            <SegmentedControl size="sm" label="Which payments" value={view} onChange={setView}>
              <SegmentedControlItem value="all" label="All" />
              <SegmentedControlItem value="alerts" label="Alerts only" />
            </SegmentedControl>
            <Button size="sm" variant="ghost" label={paused ? "Resume" : "Pause"} onClick={() => setPaused((p) => !p)} />
          </div>}>
          <Feed txns={shown} onSelect={setSelected} selected={selected} loading={status !== "offline"}
            empty={view === "alerts" ? "No alerts in the buffer. Launch an attack to make some." : "Waiting for the first payments."} />
        </Panel>
        <div className="flex w-full shrink-0 flex-col gap-6 xl:w-[340px]">
          <RiskStream risks={risks} thresholds={s?.thresholds} />
          <AttackPanel />
        </div>
      </div>
      <TxnDrawer id={selected} onClose={close} thresholds={s?.thresholds} />
    </>
  );
}

/** Overall recall, split when the held-out attack is in play: it is built to get through. */
function caughtContext(s: Summary): string {
  const novel = s.by_type?.crypto_cashout;
  const base = `${s.fraud_caught} of ${s.fraud_seen} fraud payments`;
  if (!novel?.n) return base;
  const kn = s.fraud_seen - novel.n, kc = s.fraud_caught - novel.caught;
  return `${base}. Known attacks ${kn ? Math.round((kc / kn) * 1000) / 10 : 0}%; the unseen crypto cash-out ${novel.caught} of ${novel.n}, which the Drift page flags.`;
}
