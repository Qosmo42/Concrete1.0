import { useEffect, useRef, useState } from "react";
import { SAMPLES, type Entry, type Resolutions, type Sample } from "../App";
import { BOXES, CRA_LINKS, PLAIN_NAMES, RETURN_YEAR, boxDef, type Form } from "../pipeline/forms";
import { money } from "../pipeline/checks";
import type { Amount, Outcome, PairMode, SlipDoc } from "../pipeline/types";
import { AmountsPanel } from "./AmountsPanel";
import { SOURCE_RANK, n } from "../pipeline/intake";

interface Props {
  entries: Entry[];
  mode: PairMode;
  resolutions: Resolutions;
  onResolve: (docId: string, key: string, v: "ok" | number) => void;
  onSample: (s: Sample) => void;
  onFiles: (f: FileList | File[]) => void;
  onTyped: (form: Form, year: number, payer: string, values: Record<string, number>, source: "typed" | "import", label: string) => void;
  onFocus: (id: string) => void;
  focus: string | null;
  promoted: Record<string, string>;
  onPromote: (dupId: string, ofId: string) => void;
  intro: string;
}

const CHIPS: { id: string; label: string }[] = [
  { id: "t4", label: "T4 (PDF)" },
  { id: "t4photo", label: "T4 photo" },
  { id: "t4a", label: "T4A" },
  { id: "blurry", label: "Blurry photo" },
  { id: "w2", label: "US W-2" },
  { id: "lastyear", label: "Last year’s T4" },
  { id: "t5", label: "Same T5 again" },
  { id: "receipt", label: "A receipt" },
];

const sourceWord: Record<SlipDoc["source"], string> = { pdf: "PDF", photo: "photo", import: "payroll import", typed: "typed entry" };

export function Chat(p: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const camRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState(false);
  const count = p.entries.length;
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [count, p.entries[count - 1]?.running]);

  const superseded = new Set(Object.values(p.promoted));
  const docs = p.entries
    .flatMap((e) => e.outcomes)
    .filter((o): o is Extract<Outcome, { doc: SlipDoc }> => o.kind === "added" || o.kind === "ask" || (o.kind === "duplicate" && !!p.promoted[o.doc.id]))
    .map((o) => o.doc)
    .filter((d) => !superseded.has(d.id));

  return (
    <div
      className={`phone ${drag ? "drag" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        if (e.dataTransfer.files.length) p.onFiles(e.dataTransfer.files);
      }}
    >
      <div className="phone-head">
        <span className="bot-dot" aria-hidden />
        <div>
          <b>Tax assistant</b>
          <small>demo · runs in this tab</small>
        </div>
      </div>
      <div className="msgs" ref={listRef}>
        <div className="msg user">add my tax docs</div>
        <div className="msg bot">
          Drop a T4, T4A or T5 here, snap a photo, or import from payroll.
          <div className="tools">
            <button onClick={() => fileRef.current?.click()}>⬆ Upload</button>
            <button onClick={() => camRef.current?.click()}>📷 Snap</button>
            <button onClick={() => document.getElementById("import")?.scrollIntoView({ behavior: "smooth" })}>⇄ Import</button>
          </div>
        </div>
        {p.entries.map((e) => (
          <EntryView key={e.id} e={e} {...p} />
        ))}
      </div>
      <div className="composer">
        <div className="chips" aria-label="Try a sample">
          {CHIPS.map((c) => {
            const s = SAMPLES.find((x) => x.id === c.id);
            if (!s) return null;
            return (
              <button key={c.id} className="chip" onClick={() => p.onSample(s)}>
                {c.label}
              </button>
            );
          })}
        </div>
        <div className="own">
          Try yours: fill a blank CRA{" "}
          {(["T4", "T4A", "T5"] as Form[]).map((f, i) => (
            <span key={f}>
              <a href={`forms/${f.toLowerCase()}-fill-26e.pdf`} download>
                {f}
              </a>
              {i === 0 ? ", " : i === 1 ? " or " : ""}
            </span>
          ))}{" "}
          and drop it here.
        </div>
        <AmountsPanel docs={docs} mode={p.mode} resolutions={p.resolutions} />
      </div>
      <input ref={fileRef} type="file" hidden multiple accept="application/pdf,image/*" onChange={(e) => e.target.files && p.onFiles(e.target.files)} />
      <input ref={camRef} type="file" hidden accept="image/*" capture="environment" onChange={(e) => e.target.files && p.onFiles(e.target.files)} />
    </div>
  );
}

function EntryView({ e, ...p }: { e: Entry } & Props) {
  return (
    <div className={`entry ${p.focus === e.id ? "focused" : ""}`} onClick={() => p.onFocus(e.id)}>
      <div className="msg user file">📄 {e.label}</div>
      <div className="msg bot steps">
        {e.steps
          .filter((s) => s.id !== "result")
          .map((s) => (
            <div key={s.id} className={`step ${s.state === "run" && !e.running ? "warn" : s.state}`}>
              <span className="tick" aria-hidden />
              {s.text}
              {s.progress !== undefined && s.state === "run" && e.running && <span className="prog">{Math.round(s.progress * 100)}%</span>}
            </div>
          ))}
        {e.running && <div className="step run"><span className="tick" aria-hidden />…</div>}
      </div>
      {e.outcomes.map((o, i) => (
        <OutcomeView key={i} o={o} {...p} />
      ))}
    </div>
  );
}

function OutcomeView({ o, ...p }: { o: Outcome } & Omit<Props, "entries">) {
  if (o.kind === "rejected") return <Fallback o={o} onTyped={p.onTyped} />;
  if (o.kind === "duplicate") {
    if (p.promoted[o.doc.id]) return <DocCard doc={o.doc} {...p} />;
    const better = SOURCE_RANK[o.doc.source] > SOURCE_RANK[o.of.source];
    return (
      <div className="msg bot note">
        That’s the same {o.doc.form} from {o.doc.payer || "this payer"} you added from a {sourceWord[o.of.source]}, so I kept one.
        {better && (
          <div className="ask-btns" style={{ marginTop: 6 }}>
            <button onClick={() => p.onPromote(o.doc.id, o.of.id)}>Use these {sourceWord[o.doc.source]} values instead</button>
          </div>
        )}
      </div>
    );
  }
  if (Object.values(p.promoted).includes(o.doc.id)) return <div className="msg bot note">Replaced by a later, cleaner copy of this {o.doc.form}.</div>;
  return <DocCard doc={o.doc} {...p} />;
}

function DocCard({ doc, mode, resolutions, onResolve }: { doc: SlipDoc } & Pick<Props, "mode" | "resolutions" | "onResolve">) {
  const res = resolutions[doc.id] ?? {};
  const open = doc.flags.filter((f) => !(f.code ? res[f.code] !== undefined : res[f.kind] !== undefined));
  const crossed = (a: Amount) => doc.nameDisagreements.some((d) => d.code === a.code);
  const altOf = (a: Amount) => doc.alt?.find((x) => x.code === a.code);
  return (
    <div className={`card ${open.length ? "has-asks" : "all-ok"}`}>
      <div className="card-head">
        <span className="form-badge">{doc.form}</span>
        <div>
          <b>{doc.payer || "Payer not read"}</b>
          <small>
            {PLAIN_NAMES[doc.form]} · {doc.year ?? "no year"} · {sourceWord[doc.source]}
          </small>
        </div>
        <span className={`state ${open.length ? "ask" : "ok"}`}>{open.length ? `${open.length} to check` : "Ready"}</span>
      </div>
      <ul className="rows">
        {doc.amounts.map((a) => {
          const flag = doc.flags.find((f) => f.code === a.code);
          const r = res[a.code];
          const shown = typeof r === "number" ? r : a.value;
          const wrong = mode === "name" && crossed(a);
          const alt = altOf(a);
          return (
            <li key={a.code + a.raw} className={`row ${wrong ? "bad" : flag && r === undefined ? "ask" : ""}`}>
              <span className="lbl">
                {a.label}
                <small>box {a.code}</small>
              </span>
              <span className="amt">
                {shown === null ? <em>“{a.raw}”</em> : money(shown)}
                {wrong && alt?.value != null && <small className="should">page shows {money(alt.value)}</small>}
              </span>
              {flag && r === undefined && (
                <div className="ask-box">
                  <p>{flag.message}</p>
                  <div className="ask-btns">
                    {a.value !== null && <button onClick={() => onResolve(doc.id, a.code, "ok")}>Yes, as printed</button>}
                    {flag.suggestion !== undefined && <button onClick={() => onResolve(doc.id, a.code, flag.suggestion!)}>Use {money(flag.suggestion)}</button>}
                    <EditAmount onSave={(v) => onResolve(doc.id, a.code, v)} />
                  </div>
                </div>
              )}
              {r !== undefined && <small className="confirmed">{r === "ok" ? "you confirmed" : "you changed it"}</small>}
            </li>
          );
        })}
      </ul>
      {doc.flags
        .filter((f) => f.kind === "year")
        .map((f) =>
          res.year === undefined ? (
            <div key="year" className="ask-box year">
              <p>{f.message}</p>
              <div className="ask-btns">
                <button onClick={() => onResolve(doc.id, "year", "ok")}>Keep it for my {doc.year} return</button>
              </div>
            </div>
          ) : (
            <small key="year" className="confirmed">kept for {doc.year}, left off the {RETURN_YEAR} totals</small>
          ),
        )}
      {doc.nameDisagreements.length > 0 && (
        <p className={`card-note ${mode === "name" ? "bad" : ""}`}>
          {mode === "name"
            ? `Paired by field name: ${n(doc.nameDisagreements.length, "amount")} ${doc.nameDisagreements.length === 1 ? "sits" : "sit"} under the wrong box.`
            : `Field names point at the wrong box for ${n(doc.nameDisagreements.length, "amount")} here, so I went by position.`}
        </p>
      )}
    </div>
  );
}

function EditAmount({ onSave }: { onSave: (v: number) => void }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState("");
  if (!open) return <button onClick={() => setOpen(true)}>Edit</button>;
  const n = Number(v.replace(/[$,\s]/g, ""));
  return (
    <form
      className="edit"
      onSubmit={(e) => {
        e.preventDefault();
        if (Number.isFinite(n) && v.trim()) onSave(Math.round(n * 100) / 100);
      }}
    >
      <input autoFocus inputMode="decimal" placeholder="0.00" value={v} onChange={(e) => setV(e.target.value)} aria-label="Amount" />
      <button type="submit" disabled={!v.trim() || !Number.isFinite(n)}>
        Save
      </button>
    </form>
  );
}

function Fallback({ o, onTyped }: { o: Extract<Outcome, { kind: "rejected" }>; onTyped: Props["onTyped"] }) {
  const [typing, setTyping] = useState(false);
  const canType = o.reason !== "blank" && o.reason !== "not-a-slip" && o.reason !== "wrong-form";
  return (
    <div className={`card fallback r-${o.reason}`}>
      <p className="fb-msg">{o.message}</p>
      {o.detail && <p className="fb-detail">{o.detail}</p>}
      {o.reason === "blank" && o.guessForm && (
        <p className="fb-detail">
          Blank forms are on{" "}
          <a href={CRA_LINKS[o.guessForm]} target="_blank" rel="noreferrer">
            canada.ca
          </a>
          .
        </p>
      )}
      {canType && !typing && (
        <div className="ask-btns">
          <button onClick={() => setTyping(true)}>Type the main boxes instead</button>
        </div>
      )}
      {typing && <TypeBoxes form={o.guessForm ?? "T4"} onDone={onTyped} />}
    </div>
  );
}

function TypeBoxes({ form: initial, onDone }: { form: Form; onDone: Props["onTyped"] }) {
  const [form, setForm] = useState<Form>(initial);
  const [payer, setPayer] = useState("");
  const [vals, setVals] = useState<Record<string, string>>({});
  const main = BOXES[form].filter((b) => b.main);
  const parsed = Object.fromEntries(
    Object.entries(vals)
      .filter(([, v]) => v.trim() !== "")
      .map(([k, v]) => [k, Number(v.replace(/[$,\s]/g, ""))]),
  );
  const ok = Object.keys(parsed).length > 0 && Object.values(parsed).every((n) => Number.isFinite(n));
  return (
    <form
      className="typebox"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) onDone(form, RETURN_YEAR, payer.trim() || "Typed in", parsed, "typed", `${form} typed in`);
      }}
    >
      <div className="seg small">
        {(["T4", "T4A", "T5"] as Form[]).map((f) => (
          <button type="button" key={f} className={f === form ? "on" : ""} onClick={() => (setForm(f), setVals({}))}>
            {f}
          </button>
        ))}
      </div>
      <label>
        Payer <input value={payer} onChange={(e) => setPayer(e.target.value)} placeholder="Name on the slip" />
      </label>
      {main.map((b) => (
        <label key={b.code}>
          {boxDef(form, b.code)?.label} <small>box {b.code}</small>
          <input inputMode="decimal" placeholder="0.00" value={vals[b.code] ?? ""} onChange={(e) => setVals((v) => ({ ...v, [b.code]: e.target.value }))} />
        </label>
      ))}
      <button type="submit" disabled={!ok}>
        Add to my return
      </button>
    </form>
  );
}
