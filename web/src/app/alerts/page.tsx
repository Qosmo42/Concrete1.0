"use client";

import { useCallback, useEffect, useState } from "react";
import { Feed } from "@/components/Feed";
import { TxnDrawer } from "@/components/TxnDrawer";
import { Chip, Offline, PageHeader, Panel, Reading } from "@/components/ui";
import { getJSON, type Summary, type Txn } from "@/lib/api";
import { FRAUD_LABEL, pct } from "@/lib/format";

/** The analyst's queue: everything sent to review or blocked, with the outcome once it is known. */
export default function Alerts() {
  const [alerts, setAlerts] = useState<Txn[]>([]);
  const [s, setS] = useState<Summary | null>(null);
  const [offline, setOffline] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const close = useCallback(() => setSelected(null), []);

  useEffect(() => {
    const load = () => Promise.all([getJSON<Txn[]>("/api/live/recent?alerts_only=true&limit=100"), getJSON<Summary>("/api/live/summary")])
      .then(([a, sum]) => { setAlerts(a); setS(sum); setOffline(false); setLoaded(true); }).catch(() => setOffline(true));
    load();
    const iv = setInterval(load, 2500);
    return () => clearInterval(iv);
  }, []);

  const labelled = alerts.filter((a) => a.label);
  const tp = labelled.filter((a) => a.label!.is_fraud === 1).length;
  const types = s ? Object.entries(s.by_type) : [];

  return (
    <>
      <PageHeader title="Alerts" subtitle="Everything Argus sent to review or blocked, newest first. Each row gets its real outcome one sim-hour later."
        right={labelled.length > 0 && <Chip tone="cool">{tp} of {labelled.length} confirmed fraud</Chip>} />
      {offline && <Offline />}
      {types.length > 0 && (
        <section aria-label="Caught by attack type" className="panels grid-cols-2 sm:[grid-template-columns:var(--cols)]"
          style={{ "--cols": `repeat(${types.length}, minmax(0, 1fr))` } as React.CSSProperties}>
          {types.map(([k, v]) => (
            <Reading key={k} label={FRAUD_LABEL[k] ?? k} value={pct(v.caught / Math.max(1, v.n), 0)}
              tone={v.caught / v.n > 0.8 ? "ok" : v.caught / v.n > 0.5 ? "review" : "bad"}
              context={`${v.caught} of ${v.n} caught this session`} />
          ))}
        </section>
      )}
      <Panel title="Queue" right={<span className="measured text-[13px] text-muted">{alerts.length} in the buffer</span>} className="min-h-[600px] flex-1" bodyClass="flex flex-col">
        <Feed txns={alerts} onSelect={setSelected} selected={selected} loading={!loaded && !offline}
          empty="No alerts yet. Launch an attack from the Live page and they appear here within a minute." />
      </Panel>
      <TxnDrawer id={selected} onClose={close} thresholds={s?.thresholds} />
    </>
  );
}
