// The labelled test set: every file runs through the same intake code as the chat, live, in this tab.
import { useState } from "react";
import evalJson from "../data/eval.json";
import { intake, loadSample } from "../pipeline/intake";
import { track, setMuted } from "../pipeline/telemetry";
import type { Outcome, PairMode, SlipDoc } from "../pipeline/types";
import { money } from "../pipeline/checks";

interface Item {
  id: string;
  kind: "pdf" | "image";
  path: string;
  form: string | null;
  truth: Record<string, number>;
  expect: string;
  note: string;
}
const ITEMS = evalJson as unknown as Item[];

export type Verdict = "right" | "caught" | "silent" | "extra-ask" | "missed";
interface Result {
  verdict: Verdict;
  why: string;
  outcome: string;
}

const VERDICT_TEXT: Record<Verdict, string> = {
  right: "Right",
  caught: "Wrong value, but it asked",
  silent: "Wrong value, accepted silently",
  "extra-ask": "Right, asked anyway",
  missed: "Wrong decision",
};

function describe(o: Outcome): string {
  if (o.kind === "rejected") return `turned away: ${o.reason}`;
  if (o.kind === "duplicate") return "skipped as a duplicate";
  if (o.kind === "ask") return `asked about ${o.doc.flags.map((f) => f.code ?? f.kind).join(", ")}`;
  return "added";
}

export function score(item: Item, outs: Outcome[]): Result {
  const o = outs[0];
  const outcome = o ? describe(o) : "nothing";
  if (!o) return { verdict: "missed", why: "no result", outcome };
  const [kind, arg] = item.expect.split(":");
  if (kind === "reject") return o.kind === "rejected" && o.reason === arg ? { verdict: "right", why: "", outcome } : { verdict: "missed", why: `expected to turn it away (${arg})`, outcome };
  if (kind === "duplicate") return o.kind === "duplicate" ? { verdict: "right", why: "", outcome } : { verdict: "missed", why: "expected a duplicate", outcome };
  if (o.kind !== "added" && o.kind !== "ask") return { verdict: "missed", why: `expected it read, got ${outcome}`, outcome };
  const doc = o.doc;
  const wrong: string[] = [];
  for (const [code, want] of Object.entries(item.truth)) {
    const got = doc.amounts.find((a) => a.code === code)?.value ?? null;
    if (got === null || Math.abs(got - want) > 0.005) wrong.push(`box ${code}: read ${got === null ? "nothing" : money(got)}, label ${money(want)}`);
  }
  for (const a of doc.amounts) if (!(a.code in item.truth) && a.value) wrong.push(`box ${a.code}: read ${money(a.value)}, not on the slip`);
  const askedCodes = new Set(doc.flags.flatMap((f) => [f.code ?? f.kind, ...(f.also ?? [])]));
  if (kind === "ask") {
    if (o.kind === "ask" && askedCodes.has(arg)) return { verdict: "right", why: "", outcome };
    return { verdict: "missed", why: `expected a question about ${arg}`, outcome };
  }
  if (wrong.length) {
    const wrongCodes = wrong.map((w) => w.match(/box (\w+)/)![1]);
    const allAsked = wrongCodes.every((c) => askedCodes.has(c));
    return { verdict: allAsked ? "caught" : "silent", why: wrong.join("; "), outcome };
  }
  return o.kind === "ask" ? { verdict: "extra-ask", why: doc.flags.map((f) => f.message).join(" "), outcome } : { verdict: "right", why: "", outcome };
}

export function EvalLab() {
  const [mode, setMode] = useState<PairMode>("position");
  const [results, setResults] = useState<Record<PairMode, Record<string, Result>>>({ position: {}, name: {} });
  const [running, setRunning] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  const runAll = async () => {
    setRunning(true);
    setResults({ position: {}, name: {} });
    track("eval.started", `Started the test set (${ITEMS.length} files)`, "info", { items: ITEMS.length });
    const imageCache = new Map<string, Outcome[]>();
    setMuted(true);
    for (const m of ["position", "name"] as PairMode[]) {
      const docs: SlipDoc[] = [];
      for (const it of ITEMS) {
        let outs: Outcome[];
        if (it.kind === "image" && imageCache.has(it.id)) outs = imageCache.get(it.id)!;
        else {
          const input = await loadSample(it.path, it.path.split("/").pop()!);
          outs = await intake(input, m, docs, () => {});
          if (it.kind === "image") imageCache.set(it.id, outs);
        }
        for (const o of outs) if (o.kind === "added" || o.kind === "ask") docs.push(o.doc);
        const r = score(it, outs);
        setResults((prev) => ({ ...prev, [m]: { ...prev[m], [it.id]: r } }));
      }
    }
    setMuted(false);
    setRunning(false);
    track("eval.finished", "Finished the test set", "good", {});
  };

  const res = results[mode];
  const done = Object.keys(res).length;
  const count = (v: Verdict) => Object.values(res).filter((r) => r.verdict === v).length;
  const otherMode: PairMode = mode === "position" ? "name" : "position";
  const silentOther = Object.values(results[otherMode]).filter((r) => r.verdict === "silent").length;

  return (
    <section className="lab eval" id="eval">
      <div className="lab-copy">
        <h2>The test set</h2>
        <p>{ITEMS.length} labelled files through the chat’s own code, live.</p>
        <button className="primary" onClick={runAll} disabled={running}>
          {running ? `Running… ${done}/${ITEMS.length}` : done ? "Run it again" : `Run all ${ITEMS.length}`}
        </button>
        <div className="seg small" role="group" aria-label="Pairing used for the run">
          <button className={mode === "position" ? "on" : ""} onClick={() => setMode("position")}>
            Pair by position
          </button>
          <button className={mode === "name" ? "on bad" : ""} onClick={() => setMode("name")}>
            Pair by field name
          </button>
        </div>
        {done > 0 && (
          <ul className="tally">
            <li className="right">
              <b>{count("right") + count("extra-ask")}</b> handled right{count("extra-ask") ? ` (${count("extra-ask")} asked anyway)` : ""}
            </li>
            <li className="caught">
              <b>{count("caught")}</b> wrong but asked first
            </li>
            <li className="silent">
              <b>{count("silent")}</b> wrong and accepted silently
            </li>
            <li className="missed">
              <b>{count("missed")}</b> wrong decision
            </li>
            {Object.keys(results[otherMode]).length === ITEMS.length && (
              <li className={`cmp ${silentOther ? "silent" : ""}`}>
                <b>{silentOther}</b> accepted silently when paired by {otherMode === "name" ? "field name" : "position"}
              </li>
            )}
          </ul>
        )}
        <p className="fine">Labels come from the script that made the files.</p>
      </div>
      <div className="grid">
        {ITEMS.map((it, i) => {
          const r = res[it.id];
          return (
            <button
              key={it.id}
              className={`tile ${it.kind} ${r ? `v-${r.verdict}` : running ? "pending" : ""}`}
              style={{ ["--i" as string]: i }}
              onClick={() => setOpen(open === it.id ? null : it.id)}
              aria-expanded={open === it.id}
            >
              <span className="tile-ico" aria-hidden>
                {it.kind === "image" ? "📷" : "📄"}
              </span>
              <span className="tile-name">{it.note}</span>
              {r && <span className="tile-v">{VERDICT_TEXT[r.verdict]}</span>}
              {open === it.id && r && (
                <span className="tile-detail">
                  {r.outcome}
                  {r.why && ` · ${r.why}`}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
