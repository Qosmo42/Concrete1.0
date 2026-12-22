"use client";

import { useState } from "react";
import { postJSON, type Decision } from "@/lib/api";
import { Button, Chip, Panel } from "./ui";

const FILL: Record<Decision, string> = { approve: "var(--color-rule-2)", review: "var(--color-accent)", block: "var(--color-bad)" };

/** Each of the last 60 payments as one mark; height is risk (square-root scale so small scores stay visible). */
export function RiskStream({ risks, thresholds }: { risks: { risk: number; decision: Decision }[]; thresholds?: { review: number; block: number } }) {
  const W = 300, H = 112, n = 60;
  const data = risks.slice(-n);
  const step = W / n, bw = step - 1.5;
  const y = (v: number) => Math.sqrt(Math.max(0, Math.min(1, v)));
  const counts = { approve: 0, review: 0, block: 0 };
  risks.forEach((r) => counts[r.decision]++);
  const tot = Math.max(1, risks.length);
  const share = (k: Decision) => `${((counts[k] / tot) * 100).toFixed(1)}%`;
  return (
    <Panel title="Risk, payment by payment" right={<span className="measured text-[13px] text-muted">last {data.length}</span>} bodyClass="flex flex-col gap-4 p-5">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-28 w-full" preserveAspectRatio="none" role="img"
        aria-label={`Risk of the last ${data.length} payments: ${share("approve")} approved, ${share("review")} sent to review, ${share("block")} blocked`}>
        {data.map((r, i) => {
          const h = Math.max(2, y(r.risk) * (H - 4));
          return <rect key={i} x={i * step} y={H - h} width={bw} height={h} rx={1} fill={FILL[r.decision]} />;
        })}
        {thresholds && ([["var(--color-bad)", thresholds.block], ["var(--color-accent)", thresholds.review]] as const).map(([c, v]) => (
          <line key={c} x1={0} x2={W} y1={H - y(v) * (H - 4)} y2={H - y(v) * (H - 4)} stroke={c} strokeOpacity={0.6} strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />
        ))}
      </svg>
      <dl className="grid grid-cols-3 gap-3 text-sm">
        {(["approve", "review", "block"] as const).map((k) => (
          <div key={k} className="flex flex-col gap-0.5">
            <dt className="label">{k === "approve" ? "Approved" : k === "review" ? "Review" : "Blocked"}</dt>
            <dd className={`measured ${k === "block" ? "text-bad" : k === "review" ? "text-accent" : "text-ink-2"}`}>{share(k)}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

const ATTACKS = [
  { type: "card_testing", name: "Card testing", desc: "Tiny test charges, then big buys" },
  { type: "account_takeover", name: "Account takeover", desc: "A new device drains the account to mules" },
  { type: "app_scam", name: "Scam payment", desc: "The real customer is tricked into paying" },
  { type: "crypto_cashout", name: "Crypto cash-out", desc: "Never seen in training, so drift fires", novel: true },
];

/** Inject a fraud playbook into the simulated bank and watch the model react. */
export function AttackPanel() {
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const launch = async (type: string, name: string) => {
    setBusy(type);
    try {
      await postJSON("/api/attack", { type, victims: 6 });
      setMsg({ ok: true, text: `${name} started on 6 customers. Its payments land in the ledger over the next minute.` });
    } catch (e) {
      setMsg({ ok: false, text: `Couldn't start it: ${(e as Error).message}` });
    } finally {
      setTimeout(() => setBusy(null), 5000);
    }
  };
  return (
    <Panel title="Launch an attack" bodyClass="flex flex-col">
      <ul className="flex flex-col">
        {ATTACKS.map((a) => (
          <li key={a.type} className="flex items-center gap-4 border-b border-rule px-5 py-3 last:border-b-0">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex items-center gap-2 text-[15px] font-medium">{a.name}{a.novel && <Chip tone="cool">Unseen</Chip>}</span>
              <span className="text-sm text-muted">{a.desc}</span>
            </div>
            <Button size="sm" label={busy === a.type ? "Started" : "Launch"} variant={a.novel ? "primary" : "secondary"}
              isDisabled={busy !== null} onClick={() => launch(a.type, a.name)} />
          </li>
        ))}
      </ul>
      {msg && <p role="status" className={`border-t border-rule px-5 py-3 text-sm ${msg.ok ? "text-ink-2" : "text-bad"}`}>{msg.text}</p>}
    </Panel>
  );
}
