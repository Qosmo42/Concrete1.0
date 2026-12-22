// The evidence for the headline, drawn from the field list read out of CRA's own T5 file.
import { useEffect, useState } from "react";
import { TEMPLATES, CRA_LINKS } from "../pipeline/forms";

const T5 = TEMPLATES.T5;
const sample: Record<number, [string, string]> = { 1: ["14", "60.00"], 2: ["15", "1,240.00"], 3: ["16", "186.00"] };

const num = (s: string) => s.match(/(\d+)\[0\]$/)?.[1] ?? s.match(/(\d+)$/)?.[1] ?? "?";
const containerNum = (full: string) => full.match(/\.(?:Box|Amount)(\d+)\[0\]\.[^.]+$/)?.[1] ?? "?";

export function FieldInspector() {
  const [copy, setCopy] = useState(2);
  const [by, setBy] = useState<"leaf" | "path">("leaf");
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 600px)");
    const on = () => setNarrow(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const cells = T5.otherAll.filter((w) => w.copy === copy);
  const allCodes = cells.filter((w) => /Box\. Instance/.test(w.label)).sort((a, b) => a.rect[0] - b.rect[0]);
  const allAmts = cells.filter((w) => /Amount\. Instance/.test(w.label)).sort((a, b) => a.rect[0] - b.rect[0]);
  // on a phone, show the two slots where the names cross, large enough to read
  const codes = narrow ? allCodes.slice(1) : allCodes;
  const amts = narrow ? allAmts.slice(1) : allAmts;
  const first = narrow ? 1 : 0;
  const x0 = Math.min(...codes.map((c) => c.rect[0])) - 16;
  const x1 = Math.max(...amts.map((c) => c.rect[2])) + 16;
  const W = x1 - x0;
  const VW = narrow ? 560 : 1000;
  const sx = (x: number) => ((x - x0) / W) * VW;
  const nameOf = (w: (typeof cells)[number]) => (by === "leaf" ? num(w.leaf) : containerNum(w.full));
  const crossings = allCodes.filter((c, i) => nameOf(allAmts[i]) !== nameOf(c)).length;

  return (
    <section className="lab fields" id="fields">
      <div className="lab-copy">
        <h2>The finding, field by field</h2>
        <p>
          Each “other information” box code sits beside its amount. The field names say otherwise.
        </p>
        <div className="seg" role="group" aria-label="Which copy on the page">
          {[1, 2, 3].map((c) => (
            <button key={c} className={copy === c ? "on" : ""} onClick={() => setCopy(c)} aria-pressed={copy === c}>
              Copy {c}
            </button>
          ))}
        </div>
        <div className="seg small" role="group" aria-label="Which part of the field name">
          <button className={by === "leaf" ? "on" : ""} onClick={() => setBy("leaf")}>
            Last part of the name
          </button>
          <button className={by === "path" ? "on" : ""} onClick={() => setBy("path")}>
            Full path
          </button>
        </div>
        <p className="fine">
          Source:{" "}
          <a href={CRA_LINKS.T5} target="_blank" rel="noreferrer">
            canada.ca T5 page
          </a>
, t5-fill-26e.pdf. Same in the 2024 and 2025 files; T4 and T4A are fine. On paper the slip looks right.
        </p>
      </div>
      <div className="fi-scene">
        <svg viewBox={`0 0 ${VW} 300`} role="img" aria-label={`Copy ${copy}: ${crossings} amounts named after the wrong box`}>
          <rect x="0" y="40" width={VW} height="150" rx="10" fill="#fffdf8" stroke="#1c2433" strokeWidth="2" />
          <text x="20" y="28" className="svg-label">
            {narrow ? `Copy ${copy}, slots 2 and 3` : `Other information, copy ${copy} of 3 on the page`}
          </text>
          {codes.map((c, i) => {
            const a = amts[i];
            const cx = sx(c.rect[0]);
            const cw = sx(c.rect[2]) - cx;
            const ax = sx(a.rect[0]);
            const aw = sx(a.rect[2]) - ax;
            const slot = i + 1 + first;
            // the amount whose name carries this code field's number
            const target = amts.find((x) => nameOf(x) === nameOf(c)) ?? a;
            const tx = sx(target.rect[0]) + (sx(target.rect[2]) - sx(target.rect[0])) / 2;
            const crossed = target !== a;
            return (
              <g key={c.full}>
                <rect x={cx} y={80} width={cw} height={44} rx="4" fill="#eef4ff" stroke="#1c2433" />
                <text x={cx + cw / 2} y={109} textAnchor="middle" className="cell-num">
                  {sample[slot][0]}
                </text>
                <rect x={ax} y={80} width={aw} height={44} rx="4" fill="#fff" stroke="#1c2433" />
                <text x={ax + aw - 10} y={109} textAnchor="end" className="cell-num">
                  {sample[slot][1]}
                </text>
                <text x={cx + cw / 2} y={150} textAnchor="middle" className="mono">
                  …Box{nameOf(c)}
                </text>
                <text x={ax + aw / 2} y={150} textAnchor="middle" className={`mono ${nameOf(a) !== nameOf(c) ? "bad" : ""}`}>
                  …Amount{nameOf(a)}
                </text>
                <path
                  d={`M ${cx + cw / 2} 160 C ${cx + cw / 2} ${crossed ? 270 : 200}, ${tx} ${crossed ? 270 : 200}, ${tx} 162`}
                  className={`arrow ${crossed ? "arrow-bad" : "arrow-ok"} drawn`}
                  pathLength={1}
                  fill="none"
                />
              </g>
            );
          })}
        </svg>
        <p className={`fi-verdict ${crossings ? "bad" : "ok"}`}>
          {crossings
            ? `Copy ${copy}: ${crossings} of 3 amounts are named after a different box than the one beside them.`
            : `Copy ${copy}: with this part of the name, every amount matches its box.`}
        </p>
      </div>
    </section>
  );
}
