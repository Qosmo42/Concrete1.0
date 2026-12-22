import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import samplesJson from "./data/samples.json";
import { intake, loadSample, fromValues, type Input, type Step } from "./pipeline/intake";
import { boxDef, type Form } from "./pipeline/forms";
import { track } from "./pipeline/telemetry";
import type { Outcome, PairMode, SlipDoc } from "./pipeline/types";
import { SlipScene } from "./ui/SlipScene";
import { Chat } from "./ui/Chat";
import { ImportLab } from "./ui/ImportLab";
import { EvalLab } from "./ui/EvalLab";
import { EventLog } from "./ui/EventLog";
import { FieldInspector } from "./ui/FieldInspector";
import { money } from "./pipeline/checks";
import { Tray } from "./ui/Tray";

export interface Sample {
  id: string;
  title: string;
  kind: "pdf" | "image";
  path: string;
  form: Form | null;
  payer: string;
  truth: Record<string, number>;
  note: string;
}
export const SAMPLES = samplesJson as unknown as Sample[];

export interface Entry {
  id: string;
  label: string;
  input: Input | null;
  outcomes: Outcome[];
  steps: Step[];
  running: boolean;
}

/** per doc: box code (or "year") -> "ok" or a corrected value */
export type Resolutions = Record<string, Record<string, "ok" | number>>;

const reduceMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

let entrySeq = 0;

export default function App() {
  const [mode, setModeState] = useState<PairMode>("position");
  const [entries, setEntries] = useState<Entry[]>([]);
  const [resolutions, setResolutions] = useState<Resolutions>({});
  const [focus, setFocus] = useState<string | null>(null);
  const [promoted, setPromoted] = useState<Record<string, string>>({});
  const [paused, setPaused] = useState(reduceMotion());
  const [intro, setIntro] = useState<"idle" | "name" | "fixed" | "done">("idle");
  const entriesRef = useRef(entries);
  entriesRef.current = entries;
  const introCancelled = useRef(false);

  const docsBefore = (list: Entry[], uptoId: string | null): SlipDoc[] => {
    const out: SlipDoc[] = [];
    for (const e of list) {
      if (e.id === uptoId) break;
      for (const o of e.outcomes) if (o.kind === "added" || o.kind === "ask") out.push(o.doc);
    }
    return out;
  };

  const withStableIds = (entryId: string, outs: Outcome[]): Outcome[] =>
    outs.map((o, i) => ("doc" in o ? { ...o, doc: { ...o.doc, id: `${entryId}:${i}` } } : o));

  const run = useCallback(async (input: Input, label: string, pairMode: PairMode, pace = true) => {
    const id = `e${++entrySeq}`;
    setEntries((l) => [...l, { id, label, input, outcomes: [], steps: [], running: true }]);
    setFocus(id);
    const stepQueue: Step[] = [];
    let last = performance.now();
    const onStep = async (s: Step) => {
      stepQueue.push(s);
      setEntries((l) =>
        l.map((e) => {
          if (e.id !== id) return e;
          const steps = [...e.steps.filter((x) => x.id !== s.id), s];
          return { ...e, steps };
        }),
      );
    };
    const existing = docsBefore(entriesRef.current, id);
    const outs = withStableIds(id, await intake(input, pairMode, existing, onStep));
    // keep each step on screen long enough to read
    if (pace && !reduceMotion()) {
      const spent = performance.now() - last;
      if (spent < 900) await wait(900 - spent);
      last = performance.now();
    }
    setEntries((l) => l.map((e) => (e.id === id ? { ...e, outcomes: outs, running: false } : e)));
    return outs;
  }, []);

  const runSample = useCallback(
    async (s: Sample, pairMode: PairMode = modeRef.current) => {
      track("ui.sample_chosen", `Chose the sample “${s.title}”`, "info", { sample: s.id });
      const input = await loadSample(s.path, s.path.split("/").pop()!);
      return run(input, s.title, pairMode);
    },
    [run],
  );

  const modeRef = useRef(mode);
  modeRef.current = mode;

  // Re-read every PDF entry when the pairing changes, in the original order.
  const rerun = useCallback(async (m: PairMode) => {
    const list = entriesRef.current;
    const next: Entry[] = [];
    for (const e of list) {
      if (!e.input || e.running || !/pdf/i.test(e.input.type + e.input.name)) {
        next.push(e);
        continue;
      }
      const outs = withStableIds(e.id, await intake(e.input, m, docsBefore(next, null), () => {}));
      next.push({ ...e, outcomes: outs });
    }
    setEntries(next);
  }, []);

  const setMode = useCallback(
    (m: PairMode, by: "user" | "intro" = "user") => {
      if (by === "user") introCancelled.current = true;
      setModeState(m);
      modeRef.current = m;
      track("ui.pairing_changed", m === "name" ? "Switched to pairing by field name" : "Switched to pairing by position", "info", { pairing: m, by });
      void rerun(m);
    },
    [rerun],
  );

  // First visit: read the sample T5 once by field name, then the way the page shows it.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      const hero = SAMPLES.find((s) => s.id === "t5")!;
      const rm = reduceMotion();
      if (rm) {
        await runSample(hero, "position");
        setIntro("done");
        return;
      }
      await runSample(hero, "name");
      setModeState("name");
      modeRef.current = "name";
      setIntro("name");
      await wait(3400);
      if (introCancelled.current) return setIntro("done");
      setMode("position", "intro");
      setIntro("fixed");
      await wait(2600);
      setIntro("done");
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stopIntro = () => {
    introCancelled.current = true;
    setIntro("done");
  };

  const addFiles = useCallback(
    async (files: FileList | File[]) => {
      stopIntro();
      for (const f of Array.from(files).slice(0, 6)) {
        track("ui.file_dropped", `Added a file of their own`, "info", { type: f.type || "unknown", bytes: f.size });
        const bytes = new Uint8Array(await f.arrayBuffer());
        await run({ name: f.name, type: f.type, bytes }, f.name, modeRef.current);
      }
    },
    [run],
  );

  const addTyped = useCallback((form: Form, year: number, payer: string, values: Record<string, number>, source: "typed" | "import", label: string) => {
    const id = `e${++entrySeq}`;
    const existing = docsBefore(entriesRef.current, null);
    const o = fromValues(form, year, payer, values, source, existing, (c) => boxDef(form, c)?.label ?? `Box ${c}`);
    const outs = withStableIds(id, [o]);
    setEntries((l) => [...l, { id, label, input: null, outcomes: outs, steps: [{ id: "recv", text: source === "import" ? "Imported" : "Typed in", state: "done" }], running: false }]);
    setFocus(id);
    return outs[0];
  }, []);

  const resolve = (docId: string, key: string, v: "ok" | number) => {
    setResolutions((r) => ({ ...r, [docId]: { ...(r[docId] ?? {}), [key]: v } }));
    track("doc.person_confirmed", v === "ok" ? `Confirmed box ${key} as printed` : `Changed box ${key} to ${money(v)}`, "good", { box: key, changed: v !== "ok" });
  };

  const focused = entries.find((e) => e.id === focus) ?? entries[entries.length - 1];
  const heroDoc = useMemo(() => {
    const e = entries[0];
    const o = e?.outcomes[0];
    return o && "doc" in o ? o.doc : null;
  }, [entries]);
  const swap = heroDoc?.nameDisagreements.find((d) => d.code === "16");

  return (
    <div className={`page ${paused ? "is-paused" : ""}`}>
      <header className="top">
        <div className="brand">
          <span className="brand-mark" aria-hidden />
          Slip Intake
        </div>
        <div className="top-note">Sample slips are made up. Your documents stay in your browser.</div>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <h1>CRA’s fillable T5 names two amounts after the wrong boxes.</h1>
          <p className="sub">
            {swap ? (
              <>
                Read by field name, our sample’s <b>{money(swap.positionValue ?? 0)}</b> of foreign tax paid becomes{" "}
                <b className="bad">{money(swap.nameValue ?? 0)}</b>.
              </>
            ) : (
              <span className="sub-skeleton">Reading the sample slip…</span>
            )}{" "}
            <a className="src" href="#fields">
              See the fields
            </a>
          </p>
        </div>

        <div className="stage">
          <div className="stage-left">
            <div className="pairing" role="group" aria-label="How to pair each amount with its box">
              <span className="pairing-q">Match each amount to its box by</span>
              <div className="seg">
                <button className={mode === "position" ? "on" : ""} onClick={() => setMode("position")} aria-pressed={mode === "position"}>
                  Where it sits
                </button>
                <button className={mode === "name" ? "on bad" : ""} onClick={() => setMode("name")} aria-pressed={mode === "name"}>
                  Its field name
                </button>
              </div>
              <button className="pause" onClick={() => (setPaused((p) => !p), stopIntro())} aria-label={paused ? "Play animations" : "Pause animations"}>
                {paused ? "▶" : "❚❚"}
              </button>
            </div>
            <SlipScene entry={focused} mode={mode} paused={paused} intro={intro} />
            <Tray entries={entries} focus={focused?.id ?? null} onFocus={(id) => (stopIntro(), setFocus(id))} />
          </div>
          <Chat
            entries={entries}
            mode={mode}
            resolutions={resolutions}
            onResolve={resolve}
            onSample={(s) => (stopIntro(), runSample(s))}
            onFiles={addFiles}
            onTyped={addTyped}
            onFocus={setFocus}
            focus={focused?.id ?? null}
            intro={intro}
            promoted={promoted}
            onPromote={(dup, of) => {
              setPromoted((m) => ({ ...m, [dup]: of }));
              track("doc.replaced", "Swapped a photo read for the same slip's cleaner copy", "good", {});
            }}
          />
        </div>
      </section>

      <ImportLab onImported={(vals) => addTyped("T4", 2026, vals.payer, vals.values, "import", "Payroll import")} />
      <FieldInspector />
      <EvalLab />
      <EventLog />

      <footer className="foot">
        <p>
          <b>Real:</b> PDF and photo reading, checks, duplicates and the test set, all in your browser, on CRA’s public 2026 fillable slips.{" "}
          <b>Made up:</b> people, payers, amounts and the payroll service. Not affiliated with the CRA or any tax software company. Not tax advice.
        </p>
        <p>
          Built by Abdallah Safi ·{" "}
          <a href="https://github.com/PohTeyToe/tax-docs-intake-demo" target="_blank" rel="noreferrer">
            source on GitHub
          </a>
        </p>
      </footer>
    </div>
  );
}
