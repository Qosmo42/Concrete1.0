import { useRef, useState } from "react";
import { SAMPLES } from "../App";
import { withRetry, callFake, TIMEOUT_MS, MAX_ATTEMPTS, type Network, type Attempt } from "../pipeline/importService";
import { track } from "../pipeline/telemetry";
import type { Outcome } from "../pipeline/types";

interface Props {
  onImported: (v: { payer: string; values: Record<string, number> }) => Outcome;
}

type Phase = { kind: "idle" } | { kind: "calling"; n: number } | { kind: "waiting"; next: number; ms: number } | { kind: "done"; ok: boolean; outcome?: Outcome };

const NETS: { id: Network; label: string }[] = [
  { id: "good", label: "Normal" },
  { id: "slow", label: "Slow" },
  { id: "down", label: "Down" },
];

export function ImportLab({ onImported }: Props) {
  const [net, setNet] = useState<Network>("slow");
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const ctl = useRef<AbortController | null>(null);
  const busy = phase.kind === "calling" || phase.kind === "waiting";

  const go = async () => {
    ctl.current?.abort();
    const c = new AbortController();
    ctl.current = c;
    setAttempts([]);
    track("import.started", "Started a payroll import", "info", { network: net });
    let n = 1;
    setPhase({ kind: "calling", n });
    const r = await withRetry(
      (k, signal) => {
        n = k;
        setPhase({ kind: "calling", n: k });
        return callFake(net, k, signal);
      },
      (a) => {
        setAttempts((l) => [...l, a]);
        if (a.result !== "ok")
          track(a.result === "timeout" ? "import.timeout" : "import.error", `Attempt ${a.n} ${a.result === "timeout" ? "timed out" : "failed"} after ${(a.ms / 1000).toFixed(1)} s`, "bad", {
            attempt: a.n,
            ms: a.ms,
          });
      },
      (ms, next) => {
        setPhase({ kind: "waiting", next, ms });
        track("import.retry_scheduled", `Retrying in ${(ms / 1000).toFixed(1)} s`, "ask", { next, waitMs: ms });
      },
      c.signal,
    );
    if (c.signal.aborted) return;
    if (r.ok) {
      const s = SAMPLES.find((x) => x.id === "t4")!;
      const outcome = onImported({ payer: s.payer, values: s.truth });
      track("import.succeeded", `Import worked on attempt ${r.attempts}`, "good", { attempts: r.attempts });
      setPhase({ kind: "done", ok: true, outcome });
    } else {
      track("import.fallback_shown", "Import gave up; offered upload or photo instead", "bad", { attempts: r.attempts });
      setPhase({ kind: "done", ok: false });
    }
  };

  const doneMsg =
    phase.kind === "done"
      ? phase.ok
        ? phase.outcome?.kind === "duplicate"
          ? "Imported, and matched the T4 you already uploaded, so it was kept once."
          : "Imported the T4. It’s in the chat with the other slips."
        : `No answer after ${MAX_ATTEMPTS} tries. The chat offers upload or a photo instead, so nobody is stuck.`
      : "";

  return (
    <section className="lab import" id="import">
      <div className="lab-copy">
        <h2>When the import is slow or down</h2>
        <p>Each try gets up to {TIMEOUT_MS / 1000} s. A failed try waits a little longer before the next. After three, it hands back to upload.</p>
        <div className="seg" role="group" aria-label="Payroll service">
          {NETS.map((x) => (
            <button key={x.id} className={net === x.id ? "on" : ""} onClick={() => setNet(x.id)} aria-pressed={net === x.id}>
              {x.label}
            </button>
          ))}
        </div>
        <button className="primary" onClick={go} disabled={busy}>
          {busy ? "Importing…" : "Import my T4"}
        </button>
        <p className="fine">The payroll service is simulated. The timeout, retry and fallback code is what runs.</p>
      </div>
      <div className="wire-scene" aria-live="polite">
        <svg viewBox="0 0 520 220" role="img" aria-label="Phone connected to a payroll office">
          <rect x="0" y="0" width="520" height="220" rx="18" fill="#eef4ff" />
          {/* phone */}
          <rect x="34" y="40" width="88" height="150" rx="14" fill="#1c2433" />
          <rect x="42" y="54" width="72" height="118" rx="6" fill="#fffdf8" />
          <rect x="50" y="66" width="48" height="8" rx="4" fill="#1f6feb" />
          <rect x="50" y="82" width="56" height="6" rx="3" fill="#cbd3e1" />
          <rect x="50" y="94" width="40" height="6" rx="3" fill="#cbd3e1" />
          {/* office */}
          <g transform="translate(380 46)">
            <rect x="0" y="22" width="110" height="122" rx="4" fill="#fffdf8" stroke="#1c2433" strokeWidth="3" />
            <path d="M-8 26 L55 -4 L118 26" fill="#f6c453" stroke="#1c2433" strokeWidth="3" strokeLinejoin="round" />
            {[0, 1, 2].map((r) => [0, 1, 2].map((c) => <rect key={`${r}${c}`} x={14 + c * 30} y={40 + r * 28} width="20" height="16" rx="2" fill={phase.kind === "done" && !phase.ok ? "#cbd3e1" : "#9cc3ff"} />))}
            <text x="55" y="160" textAnchor="middle" className="svg-label">
              Payroll
            </text>
          </g>
          <path d="M122 118 C 210 60, 290 170, 380 118" stroke="#1c2433" strokeWidth="3" fill="none" strokeDasharray={net === "down" ? "6 8" : undefined} />
          {phase.kind === "calling" && (
            <circle r="7" className={`packet ${net}`} fill="#1f6feb">
              <animateMotion dur={net === "good" ? "0.7s" : net === "slow" && phase.n === 1 ? "4s" : "0.9s"} repeatCount="indefinite" path="M122 118 C 210 60, 290 170, 380 118" />
            </circle>
          )}
          {phase.kind === "waiting" && (
            <g>
              <circle cx="250" cy="116" r="22" fill="#fff4d6" stroke="#b7791f" strokeWidth="3" />
              <path d="M250 116 L250 102" stroke="#b7791f" strokeWidth="3" strokeLinecap="round" className="clock-hand" />
            </g>
          )}
          {phase.kind === "done" && (
            <g>
              <circle cx="250" cy="116" r="22" fill={phase.ok ? "#e4f5ec" : "#fdecec"} stroke={phase.ok ? "#12805c" : "#d64545"} strokeWidth="3" />
              <text x="250" y="124" textAnchor="middle" fontSize="22" fill={phase.ok ? "#12805c" : "#d64545"}>
                {phase.ok ? "✓" : "✕"}
              </text>
            </g>
          )}
        </svg>
        <ol className="attempts">
          {attempts.map((a) => (
            <li key={a.n} className={a.result}>
              Try {a.n}: {a.result === "ok" ? "answered" : a.result === "timeout" ? "no answer, gave up" : "service error"} after {(a.ms / 1000).toFixed(1)} s
            </li>
          ))}
          {phase.kind === "waiting" && <li className="wait">Waiting {(phase.ms / 1000).toFixed(1)} s before try {phase.next}</li>}
          {phase.kind === "calling" && <li className="run">Try {phase.n}…</li>}
        </ol>
        {doneMsg && <p className={`done ${phase.kind === "done" && phase.ok ? "ok" : "bad"}`}>{doneMsg}</p>}
      </div>
    </section>
  );
}
