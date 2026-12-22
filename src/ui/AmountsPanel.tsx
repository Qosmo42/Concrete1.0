import { useState } from "react";
import type { Resolutions } from "../App";
import { RETURN_YEAR, boxDef } from "../pipeline/forms";
import { money } from "../pipeline/checks";
import type { Amount, PairMode, SlipDoc } from "../pipeline/types";

interface Row {
  key: string; // form + box, e.g. "T5 16"
  label: string;
  total: number;
  pageTotal: number; // the same box if every amount were paired by position
  asks: number;
}

/** Totals per slip box across this year's slips. Where each box ends up on a return depends on the
 *  person's situation, so the panel stops at the slip amounts and leaves that step for review. */
function rows(docs: SlipDoc[], mode: PairMode, res: Resolutions): Row[] {
  const map = new Map<string, Row>();
  for (const d of docs) {
    if (d.year !== RETURN_YEAR) continue;
    const r = res[d.id] ?? {};
    const pagewise: Amount[] = mode === "name" && d.alt ? d.alt : d.amounts;
    const add = (a: Amount, key: "total" | "pageTotal") => {
      const def = boxDef(d.form, a.code);
      if (!def || a.value === null) return;
      const v = typeof r[a.code] === "number" ? (r[a.code] as number) : a.value;
      const k = `${d.form} ${def.code}`;
      const row = map.get(k) ?? { key: k, label: def.label, total: 0, pageTotal: 0, asks: 0 };
      row[key] += v;
      if (key === "total" && d.flags.some((f) => f.code === a.code || f.also?.includes(a.code)) && r[a.code] === undefined) row.asks++;
      map.set(k, row);
    };
    d.amounts.forEach((a) => add(a, "total"));
    pagewise.forEach((a) => add(a, "pageTotal"));
  }
  return [...map.values()];
}

export function AmountsPanel({ docs, mode, resolutions }: { docs: SlipDoc[]; mode: PairMode; resolutions: Resolutions }) {
  const [open, setOpen] = useState(false);
  const rs = rows(docs, mode, resolutions);
  const isOff = (x: Row) => Math.abs(x.total - x.pageTotal) > 0.005;
  const off = rs.filter(isOff);
  // closed, it lists only what needs a look; open, every box
  const shown = open ? rs : rs.filter((x) => isOff(x) || x.asks > 0);
  return (
    <div className={`ret ${off.length ? "has-off" : ""}`}>
      <button className="ret-head" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span>Slip amounts for review</span>
        <span className="ret-count">
          {rs.length ? `${RETURN_YEAR} · ${rs.length} boxes · ${open ? "hide" : "show all"}` : "nothing yet"}
        </span>
      </button>
      {rs.length > 0 && !shown.length && <p className="ret-ok">Nothing to check.</p>}
      {shown.length > 0 && (
        <ul>
          {shown.map((x) => {
            const bad = isOff(x);
            return (
              <li key={x.key} className={bad ? "bad" : x.asks ? "ask" : ""}>
                <span>
                  {x.label} <small>{x.key.replace(" ", " box ")}</small>
                </span>
                <b>
                  {money(x.total)}
                  {bad && <small> should be {money(x.pageTotal)}</small>}
                  {!bad && x.asks > 0 && <small> once you confirm</small>}
                </b>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
