"use client";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { hexOk, hsvToRgb, nearest, PALETTE, producible, rgbToHsv, toHex, toRgb } from "@/lib/design";
import { labText } from "@/ui/labText";
import { useT } from "@/ui/platform";

const load = (k: string): string[] => { try { const a = JSON.parse(localStorage.getItem(k) ?? "[]"); return Array.isArray(a) ? a.filter((x) => typeof x === "string" && hexOk(x)) : []; } catch { return []; } };
const store = (k: string, v: string[]) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* opslag uit: alleen deze sessie */ } };

export function ColorPicker({ hex, onChange, onMetal }: { hex: string; onChange: (h: string, done?: boolean) => void; onMetal?: () => void }) {
  const { l } = useT(), T = labText[l], ring = useRef<HTMLDivElement>(null);
  const [hsv, setHsv] = useState(() => rgbToHsv(...toRgb(hex))), [txt, setTxt] = useState(hex), [rec, setRec] = useState<string[]>([]), [fav, setFav] = useState<string[]>([]), mine = useRef(hex);
  useEffect(() => { setRec(load("iibxng.recent")); setFav(load("iibxng.fav")); }, []); // eslint-disable-line react-hooks/set-state-in-effect
  // kleur van buiten (ander onderdeel, ongedaan maken): neem die over, maar bewaar de toon bij grijs
  useEffect(() => { if (hex !== mine.current) { mine.current = hex; const n = rgbToHsv(...toRgb(hex)); setHsv((o) => [n[1] ? n[0] : o[0], n[1], n[2]]); } setTxt(hex); }, [hex]); // eslint-disable-line react-hooks/set-state-in-effect
  const remember = (h: string) => setRec((r) => { const n = [h, ...r.filter((x) => x !== h)].slice(0, 8); store("iibxng.recent", n); return n; });
  const emit = (n: [number, number, number], done = false) => { setHsv(n); const h = toHex(...hsvToRgb(...n)); mine.current = h; onChange(h, done); if (done) remember(h); };
  const pick = (h: string) => { mine.current = h; setHsv(rgbToHsv(...toRgb(h))); onChange(h, true); remember(h); };
  const turn = (e: PointerEvent, done = false) => { const b = ring.current!.getBoundingClientRect(), a = (Math.atan2(e.clientX - b.left - b.width / 2, -(e.clientY - b.top - b.height / 2)) * 180) / Math.PI; emit([(a + 360) % 360, hsv[1] < 0.05 ? 0.8 : hsv[1], hsv[2] < 0.1 ? 0.7 : hsv[2]], done); };
  const keys = (e: KeyboardEvent) => { const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 15, PageDown: -15 }[e.key]; if (d) { e.preventDefault(); emit([(hsv[0] + d + 360) % 360, hsv[1], hsv[2]], true); } };
  const rgb = toRgb(hex), pure = toHex(...hsvToRgb(hsv[0], 1, 1)), near = nearest(hex), isFav = fav.includes(hex);
  const setF = (n: string[]) => { setFav(n); store("iibxng.fav", n); };
  const dots = (a: string[], lab: string) => a.length > 0 && <div className="pal"><span>{lab}</span><div>{a.map((h) => <button key={h} type="button" style={{ background: h }} aria-label={h} title={h} aria-pressed={h === hex} onClick={() => pick(h)} />)}</div></div>;
  return (
    <div className="picker">
      <div className="pk-top">
        <div ref={ring} className="ring" role="slider" tabIndex={0} aria-label={T.wheel} aria-valuemin={0} aria-valuemax={359} aria-valuenow={Math.round(hsv[0]) % 360} onKeyDown={keys}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); turn(e); }} onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && turn(e)} onPointerUp={(e) => turn(e, true)}>
          <i style={{ transform: `rotate(${hsv[0]}deg)` }}><b style={{ background: pure }} /></i><span style={{ background: hex }} />
        </div>
        <div className="pk-num">
          <label>HEX<input id="hex" value={txt} maxLength={7} spellCheck={false} onChange={(e) => { const v = e.target.value.startsWith("#") ? e.target.value : "#" + e.target.value; setTxt(v); if (hexOk(v)) pick(v.toLowerCase()); }} onBlur={() => setTxt(hex)} /></label>
          <div className="rgb">{(["R", "G", "B"] as const).map((c, i) => <label key={c}>{c}<input id={"rgb-" + c} inputMode="numeric" value={rgb[i]} onChange={(e) => { const n = [...rgb] as typeof rgb; n[i] = Math.min(255, +e.target.value.replace(/\D/g, "") || 0); pick(toHex(...n)); }} /></label>)}</div>
          <button type="button" className="link" onClick={() => setF(isFav ? fav.filter((x) => x !== hex) : [hex, ...fav].slice(0, 12))}>{isFav ? T.favDel : T.favAdd}</button>
        </div>
      </div>
      {([["sat", 1], ["val", 2]] as const).map(([k, i]) => <label key={k} className="sl">{T[k]}<input id={"c-" + k} type="range" min={0} max={100} value={Math.round(hsv[i] * 100)}
        style={{ background: i === 1 ? `linear-gradient(90deg, ${toHex(...hsvToRgb(hsv[0], 0, hsv[2]))}, ${toHex(...hsvToRgb(hsv[0], 1, hsv[2]))})` : `linear-gradient(90deg, #000, ${toHex(...hsvToRgb(hsv[0], hsv[1], 1))})` }}
        onChange={(e) => { const n = [...hsv] as typeof hsv; n[i] = +e.target.value / 100; emit(n); }} onPointerUp={() => emit(hsv, true)} onKeyUp={() => emit(hsv, true)} /></label>)}
      <p className="prod">{producible(hex) ? <>{near[l]} ({near.code}). {T.inPal}.</> : <>{T.free} <i className="dot" style={{ background: near.hex }} /> {near[l]} ({near.code}) <button type="button" className="link" onClick={() => { pick(near.hex); if (near.metallic) onMetal?.(); }}>{T.use}</button></>}</p>
      <div className="pal"><span>{T.palette}</span><div>{PALETTE.map((p) => <button key={p.code} type="button" className={p.metallic ? "met" : ""} style={{ background: p.metallic ? `linear-gradient(135deg, ${p.hex} 20%, #fff8 50%, ${p.hex} 75%), ${p.hex}` : p.hex }} title={`${p[l]} (${p.code})`} aria-label={p[l]} aria-pressed={p.hex === hex} onClick={() => { pick(p.hex); if (p.metallic) onMetal?.(); }} />)}</div></div>
      {dots(rec, T.recent)}{dots(fav, T.fav)}
      <p className="small">{T.palNote}</p>
    </div>
  );
}
