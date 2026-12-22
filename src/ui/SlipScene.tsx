// The slip on the desk. Box outlines, the pairing arrows and the camera all come from the
// real field positions read out of the file (or, for a photo, from the alignment).
import { useEffect, useRef, useState } from "react";
import type { Entry } from "../App";
import type { Amount, PairMode, Rect, SlipDoc, SlipView } from "../pipeline/types";

interface Props {
  entry: Entry | undefined;
  mode: PairMode;
  paused: boolean;
  intro: "idle" | "name" | "fixed" | "done";
}

type Box = [number, number, number, number]; // x, y, w, h

const toView = (r: Rect, v: SlipView): Rect => {
  if (v.pdfSpace) return [r[0] - v.box[0], r[1] - v.box[1], r[2] - v.box[0], r[3] - v.box[1]];
  const t = v.transform;
  if (!t) return r;
  return [t.s * r[0] + t.tx, t.s * r[1] + t.ty, t.s * r[2] + t.tx, t.s * r[3] + t.ty];
};

function fitAspect(b: Box, aspect: number, full: Box): Box {
  let [x, y, w, h] = b;
  if (w / h > aspect) {
    const nh = w / aspect;
    y -= (nh - h) / 2;
    h = nh;
  } else {
    const nw = h * aspect;
    x -= (nw - w) / 2;
    w = nw;
  }
  // keep inside the slip where possible
  x = Math.max(full[0], Math.min(x, full[0] + full[2] - w));
  y = Math.max(full[1], Math.min(y, full[1] + full[3] - h));
  return [x, y, w, h];
}

function useTween(target: Box, paused: boolean) {
  const [box, setBox] = useState(target);
  const from = useRef(target);
  const raf = useRef(0);
  const key = target.join(",");
  useEffect(() => {
    cancelAnimationFrame(raf.current);
    if (paused) {
      setBox(target);
      from.current = target;
      return;
    }
    const start = performance.now();
    const a = from.current;
    const dur = 900;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / dur);
      const e = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
      const b = a.map((v, i) => v + (target[i] - v) * e) as Box;
      setBox(b);
      from.current = b;
      if (p < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, paused]);
  return box;
}

function statusOf(a: Amount, doc: SlipDoc, mode: PairMode): "ok" | "ask" | "bad" {
  const crossed = doc.nameDisagreements.some((d) => d.code === a.code);
  if (crossed && mode === "name") return "bad";
  if (doc.flags.some((f) => f.code === a.code)) return "ask";
  return "ok";
}

export function SlipScene({ entry, mode, paused, intro }: Props) {
  const outcome = entry?.outcomes[0];
  const doc = outcome && "doc" in outcome ? outcome.doc : null;
  const view = doc?.view ?? (outcome?.kind === "rejected" ? outcome.view : undefined);
  const W = view?.width ?? 612;
  const H = view?.height ?? 282;
  const aspect = 612 / 300;
  const full: Box = [0, 0, W, H];
  const pad = W * 0.05;
  const fullFit = fitAspect([-pad, -pad, W + pad * 2, H + pad * 2], aspect, [-W, -H, W * 3, H * 3]);

  // camera: whole slip, or close on the amounts the field names get wrong
  let target = fullFit;
  if (doc && view && doc.nameDisagreements.length && (intro === "name" || intro === "fixed" || mode === "name")) {
    const rs = doc.amounts.filter((a) => a.codeRect).flatMap((a) => [toView(a.rect!, view), toView(a.codeRect!, view)]);
    if (rs.length) {
      const x0 = Math.min(...rs.map((r) => r[0])) - 40;
      const x1 = Math.max(...rs.map((r) => r[2])) + 14;
      const y0 = Math.min(...rs.map((r) => r[1])) - 50;
      const y1 = Math.max(...rs.map((r) => r[3])) + 40;
      target = fitAspect([x0, y0, x1 - x0, y1 - y0], aspect, full);
    }
  }
  const cam = useTween(target, paused);
  const [scanKey, setScanKey] = useState(0);
  useEffect(() => setScanKey((k) => k + 1), [entry?.id, entry?.running]);

  const amounts = doc && view ? doc.amounts.filter((a) => a.rect) : [];
  const blurry = outcome?.kind === "rejected" && outcome.reason === "blurry";
  const caption = !entry
    ? "Loading a sample slip…"
    : entry.running
      ? "Reading…"
      : doc
        ? `${doc.form} · ${doc.payer || "payer not read"} · ${doc.year ?? "no year"}${doc.copies > 1 ? ` · ${doc.copies} copies on the page, counted once` : ""}`
        : outcome?.kind === "rejected"
          ? outcome.message
          : "";

  return (
    <div className={`scene ${paused ? "paused" : ""}`}>
      <svg viewBox={cam.join(" ")} preserveAspectRatio="xMidYMid slice" role="img" aria-label={`Slip on a desk. ${caption}`}>
        <defs>
          <pattern id="wood" width="120" height="40" patternUnits="userSpaceOnUse">
            <rect width="120" height="40" fill="#e3c79b" />
            <path d="M0 9 C 30 5, 60 14, 120 8 M0 24 C 40 20, 80 30, 120 22 M0 35 C 30 33, 70 39, 120 34" stroke="#cfae7c" strokeWidth="1.6" fill="none" />
          </pattern>
          <filter id="shadow" x="-10%" y="-10%" width="120%" height="130%">
            <feDropShadow dx="2" dy="6" stdDeviation="6" floodColor="#5b3d16" floodOpacity="0.28" />
          </filter>
          <linearGradient id="beam" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#1f6feb" stopOpacity="0" />
            <stop offset="0.8" stopColor="#1f6feb" stopOpacity="0.16" />
            <stop offset="1" stopColor="#1f6feb" stopOpacity="0.55" />
          </linearGradient>
          <marker id="arrow-ok" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="M0 0 L10 5 L0 10 z" fill="#12805c" />
          </marker>
          <marker id="arrow-bad" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="M0 0 L10 5 L0 10 z" fill="#d64545" />
          </marker>
        </defs>
        <rect x={-W} y={-H} width={W * 3} height={H * 3} fill="url(#wood)" />
        {/* an envelope under the slip and a mug ring, so it reads as someone's table */}
        <g opacity="0.95">
          <rect x={W * 0.55} y={-34} width={W * 0.52} height={H * 0.62} rx="6" fill="#f4ead7" transform={`rotate(6 ${W * 0.8} ${H * 0.2})`} filter="url(#shadow)" />
          <path d={`M ${W * 0.56} ${-30} L ${W * 0.8} ${H * 0.16} L ${W * 1.06} ${-8}`} stroke="#dccdb0" strokeWidth="3" fill="none" transform={`rotate(6 ${W * 0.8} ${H * 0.2})`} />
          <circle cx={-46} cy={H * 0.78} r="38" fill="none" stroke="#b98d55" strokeWidth="5" opacity="0.4" />
        </g>
        {view && (
          <g filter="url(#shadow)">
            <image href={view.url} x="0" y="0" width={W} height={H} preserveAspectRatio="none" className={blurry ? "img-blurry" : ""} />
          </g>
        )}
        {!view && <rect x="0" y="0" width={W} height={H} fill="#fffdf8" filter="url(#shadow)" />}
        {!view && entry && !entry.running && outcome?.kind === "rejected" && (
          <text x={W / 2} y={H / 2} textAnchor="middle" dominantBaseline="middle" className="scene-file">
            {entry.label}
          </text>
        )}
        {entry && !paused && (
          <rect key={scanKey} className="beam" x="0" y={-H * 0.25} width={W} height={H * 0.25} fill="url(#beam)" style={{ ["--h" as string]: `${H * 1.25}px` }} />
        )}
        {view &&
          doc &&
          amounts.map((a) => {
            const r = toView(a.rect!, view);
            const st = statusOf(a, doc, mode);
            return (
              <g key={`${a.code}-${r.join()}`} className={`hl hl-${st}`}>
                <rect x={r[0] - 1.5} y={r[1] - 1.5} width={r[2] - r[0] + 3} height={r[3] - r[1] + 3} rx="2.5" />
              </g>
            );
          })}
        {view &&
          doc &&
          amounts
            .filter((a) => a.codeRect)
            .map((a) => {
              const c = toView(a.codeRect!, view);
              const r = toView(a.rect!, view);
              const crossed = doc.nameDisagreements.some((d) => d.code === a.code) && mode === "name";
              const sx = (c[0] + c[2]) / 2;
              const sy = c[3] + 2;
              const ex = r[0] + 12;
              const ey = r[3] + 2;
              const lift = crossed ? 26 + Math.abs(ex - sx) * 0.08 : 12;
              const d = `M ${sx} ${sy} C ${sx} ${sy + lift}, ${ex} ${ey + lift}, ${ex} ${ey + 1}`;
              return (
                <path
                  key={`arr-${a.code}-${mode}`}
                  d={d}
                  className={`arrow ${crossed ? "arrow-bad" : "arrow-ok"}`}
                  markerEnd={`url(#${crossed ? "arrow-bad" : "arrow-ok"})`}
                  pathLength={1}
                />
              );
            })}
        {blurry && (
          <g className="stamp">
            <rect x={W * 0.3} y={H * 0.38} width={W * 0.4} height={H * 0.22} rx="10" />
            <text x={W * 0.5} y={H * 0.52} textAnchor="middle">
              Too blurry to trust
            </text>
          </g>
        )}
      </svg>
      <div className="scene-caption" aria-live="polite">
        {intro === "name" && doc?.nameDisagreements.length ? (
          <span className="pill bad">Pairing by field name: the arrows cross</span>
        ) : intro === "fixed" ? (
          <span className="pill ok">Paired by where each amount sits</span>
        ) : (
          <span>{caption}</span>
        )}
      </div>
    </div>
  );
}
