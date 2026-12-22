// The pile of slips added so far. Tap one to put it back on the desk.
import type { Entry } from "../App";

export function Tray({ entries, focus, onFocus }: { entries: Entry[]; focus: string | null; onFocus: (id: string) => void }) {
  if (!entries.length) return null;
  return (
    <div className="tray" aria-label="Documents added so far">
      {entries.map((e, i) => {
        const o = e.outcomes[0];
        const form = o && "doc" in o ? o.doc.form : o?.kind === "rejected" ? (o.guessForm ?? (e.input && /image/.test(e.input.type) ? "Photo" : "File")) : "…";
        const tone = e.running ? "run" : !o ? "run" : o.kind === "added" ? "ok" : o.kind === "ask" ? "ask" : o.kind === "duplicate" ? "dup" : "bad";
        const word = e.running ? "reading" : !o ? "" : o.kind === "added" ? "ready" : o.kind === "ask" ? "check" : o.kind === "duplicate" ? "duplicate" : "turned away";
        return (
          <button
            key={e.id}
            className={`slipcard t-${tone} ${focus === e.id ? "on" : ""}`}
            style={{ ["--r" as string]: `${((i * 37) % 7) - 3}deg` }}
            onClick={() => onFocus(e.id)}
            title={e.label}
          >
            <span className="sc-form">{form}</span>
            <span className="sc-lines" aria-hidden>
              <i />
              <i />
              <i />
            </span>
            <span className="sc-word">{word}</span>
          </button>
        );
      })}
    </div>
  );
}
