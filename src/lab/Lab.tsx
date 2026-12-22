"use client";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { check, CUSTOM, CUSTOM_IDS, decode, encode, FINISHES, FONTS, newEl, OUNCES, poster, price, priceLines, sanitize, SIZES, templates, visibleParts, type CustomId, type Design, type El, type Finish, type Part, type Zone } from "@/lib/design";
import { money } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import { labText } from "@/ui/labText";
import { Img, To, useGo, usePlatform, useT } from "@/ui/platform";
import { ColorPicker } from "./ColorPicker";
import type { ProductScene, View } from "./ProductScene";
import { readLogo, type UpErr } from "./upload";
import { overview } from "./overview";

const decodeMaybe = (c?: string | null) => (c ? decode(c) : null);
/** Elk product heeft een eigen concept; handschoenen houden de oude sleutel. */
const draftKey = (p: CustomId) => (p === "gloves" ? "iibxng.draft" : `iibxng.draft.${p}`);
const FLAGS = "nl be sr cw aw ma tr de fr es gb us it pt pl ie br mx cu ng gh cv id ua".split(" ");
type Tab = "base" | "colors" | "print" | "done";

export function Lab({ product }: { product: CustomId }) {
  const { l, t } = useT(), T = labText[l], pf = usePlatform(), st = useStore(), go = useGo(), def = CUSTOM[product], TPL = templates(product), glove = product === "gloves", VN = glove ? T.views : T.views2;
  const [d, setD] = useState<Design>(TPL.black), [tpl, setTpl] = useState("black"), [tab, setTab] = useState<Tab>("base"), [part, setPart] = useState<Part>(Object.keys(def.parts)[0]), [elId, setEl] = useState<string | null>(null);
  const [phase, setPhase] = useState<"load" | "ok" | "no3d">("load"), [prog, setProg] = useState(0), [msg, setMsg] = useState(""), [upErr, setUpErr] = useState<UpErr | null>(null), [code, setCode] = useState(""), [busy, setBusy] = useState(false);
  const hist = useRef<{ a: Design[]; i: number }>({ a: [], i: -1 }), [hi, setHi] = useState({ i: 0, n: 1 }), cv = useRef<HTMLCanvasElement>(null), sc = useRef<ProductScene | null>(null), savedId = useRef<string | undefined>(undefined), dRef = useRef(d), timer = useRef<ReturnType<typeof setTimeout>>(undefined), tabs = useRef<HTMLDivElement>(null);

  const push = useCallback((n: Design) => { const h = hist.current; h.a = [...h.a.slice(0, h.i + 1), n].slice(-50); h.i = h.a.length - 1; setHi({ i: h.i, n: h.a.length }); }, []);
  const apply = useCallback((n: Design) => { dRef.current = n; setD(n); void sc.current?.setDesign(n); }, []);
  /** done=false: live slepen, pas na een korte pauze één stap in de geschiedenis. */
  const change = useCallback((f: (x: Design) => Design, done = true) => {
    const n = f(dRef.current); apply(n); setMsg(""); clearTimeout(timer.current);
    if (done) { push(n); return; }
    timer.current = setTimeout(() => push(dRef.current), 350);
  }, [apply, push]);
  const step = (k: number) => { clearTimeout(timer.current); const h = hist.current; h.i = Math.max(0, Math.min(h.a.length - 1, h.i + k)); setHi({ i: h.i, n: h.a.length }); apply(h.a[h.i]); };

  useEffect(() => { // openen: deellink, gekozen ontwerp, of laatste concept
    let s: Design | null = decodeMaybe(pf.initialCode?.());
    try {
      const c = sessionStorage.getItem("iibxng.code"); if (c) { s = decode(c); sessionStorage.removeItem("iibxng.code"); }
      const id = sessionStorage.getItem("iibxng.open");
      if (!s && id) { const x = JSON.parse(localStorage.getItem("iibxng.v1") ?? "{}").saved?.find((y: { id: string }) => y.id === id); s = x ? sanitize(x.design) : null; savedId.current = s ? id : undefined; sessionStorage.removeItem("iibxng.open"); }
      if (!s) s = sanitize(JSON.parse(localStorage.getItem(draftKey(product)) ?? "null"));
    } catch { /* geen opslag: begin met de standaardstijl */ }
    const n = s?.product === product ? s : dRef.current; apply(n); push(n);
    let dead = false, g: ProductScene | null = null;
    const probe = document.createElement("canvas");
    if (!probe.getContext("webgl2")) { setPhase("no3d"); return; } 
    import("./ProductScene").then(async ({ ProductScene }) => {
      if (dead || !cv.current) return;
      g = new ProductScene(cv.current, product, { flags: (c) => pf.asset(`flags/${c}.svg`), onPick: (p, zone) => { if (zone) { const e = [...dRef.current.els].reverse().find((x) => x.zone === p); setEl(e?.id ?? null); setTab("print"); } else if (visibleParts(dRef.current).includes(p)) { setPart(p); setTab("colors"); } } });
      await g.setDesign(dRef.current); await g.load(pf.asset(`models/${def.model}.glb`), setProg);
      if (dead) return; sc.current = g; await g.setDesign(dRef.current); setPhase("ok");
    }).catch(() => { if (!dead) setPhase("no3d"); });
    return () => { dead = true; g?.dispose(); sc.current = null; clearTimeout(timer.current); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const x = setTimeout(() => { if (hist.current.i < 0) return; try { localStorage.setItem(draftKey(product), JSON.stringify(d)); } catch { /* vol of uit */ } }, 400); return () => clearTimeout(x); }, [d, product]);

  const el = d.els.find((e) => e.id === elId) ?? null;
  useEffect(() => { sc.current?.setGuide(tab === "print" && el ? el.zone : null); }, [tab, el, phase]);
  const look = (z: Zone) => sc.current?.view(def.zones[z].view);
  const setE = (p: Partial<El>, done = true) => change((x) => ({ ...x, els: x.els.map((e) => (e.id === elId ? { ...e, ...p } : e)) }), done);
  const addEl = (k: El["kind"], o: Partial<El> = {}) => {
    let z: Zone = k === "text" ? def.textZone : k === "flag" ? def.flagZone : k === "patch" && glove ? "wrist" : def.logoZone;
    const used = (q: Zone) => dRef.current.els.some((x) => x.zone === q);
    if (used(z) && (def.zones[z].aspect ?? 1) < 0.5) z = Object.keys(def.zones).find((q) => !used(q)) ?? z; // smalle band is vol: kies een vrije plek
    const e = newEl(k, z, { ...(k === "flag" && !glove ? { scale: 0.4 } : {}), ...o });
    // staat er al iets op deze plek, zet het nieuwe element dan eronder
    if (used(z)) { if (k === "text") { e.y = glove ? -0.34 : -0.28; e.scale = 0.6; } else if (k !== "patch" && (def.zones[z].aspect ?? 1) > 0.5) e.y = -0.28; }
    change((x) => ({ ...x, els: [...x.els, e] })); setEl(e.id); look(e.zone);
  };
  const setColor = (hex: string, done = true) => change((x) => ({ ...x, parts: { ...x.parts, [part]: { ...x.parts[part], hex } } }), done);
  const setFin = (finish: Finish) => change((x) => ({ ...x, parts: { ...x.parts, [part]: { ...x.parts[part], finish } } }));
  const upload = async (f?: File) => { if (!f) return; setUpErr(null); const r = await readLogo(f); if (typeof r === "string") setUpErr(r); else addEl("image", { image: r, scale: 0.5 }); };
  const views = async (s = 420) => { const g = sc.current; return g ? { front: await g.snapshot("front", s), thumb: await g.snapshot("thumb", s), back: await g.snapshot("back", s) } : {}; };
  const issues = check(d), block = issues.filter((i) => i.level === "block"), warn = issues.filter((i) => i.level === "warn");
  const toCart = async () => { setBusy(true); try { st.addCustom(dRef.current, await views()); } finally { setBusy(false); } };
  const save = async () => { savedId.current = st.save(dRef.current, await sc.current?.snapshot("front", 360, "#1b1c1f"), savedId.current); setMsg(T.saved); };
  const share = async () => { const c = encode(d); try { await navigator.clipboard.writeText(pf.shareUrl ? pf.shareUrl(c) : c); setMsg(T.copied + (d.els.some((e) => e.image) ? ". " + T.noUp : "")); } catch { setMsg(T.copyNo); } };
  const loadCode = () => { const x = decode(code.replace(/^.*[?&]d=/, "")); if (!x) return setMsg(T.loadNo); if (x.product !== product) { try { sessionStorage.setItem("iibxng.code", encode(x)); } catch { return setMsg(t.storageFail); } return go({ k: "lab", id: x.product }); } savedId.current = undefined; change(() => x); setEl(null); setCode(""); setTab("base"); };
  const download = async () => { if (sc.current && pf.save) await pf.save(`IIBXNG-${def.slug[l]}.png`, await overview(d, await views(900), l)); };
  const stageKeys = (e: KeyboardEvent) => { const k = { ArrowLeft: [-0.2, 0], ArrowRight: [0.2, 0], ArrowUp: [0, -0.15], ArrowDown: [0, 0.15] }[e.key]; if (k) { e.preventDefault(); sc.current?.rotate(k[0], k[1]); } };
  const tabKeys = (e: KeyboardEvent) => { const a: Tab[] = ["base", "colors", "print", "done"], k = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (k) { const n = a[(a.indexOf(tab) + k + 4) % 4]; setTab(n); tabs.current?.querySelector<HTMLElement>(`#t-${n}`)?.focus(); } };

  return (
    <><nav className="swap" aria-label={T.swap}><ul className="wrap">{CUSTOM_IDS.map((id) => <li key={id}><To r={{ k: "lab", id }} aria-current={id === product ? "page" : undefined}><Img name={poster(id, "black")} alt="" eager />{CUSTOM[id].name[l]}</To></li>)}</ul></nav>
    <div className="lab">
      <div className="stage">
        <div className="cv" tabIndex={phase === "ok" ? 0 : -1} role="application" aria-label={T.stage} onKeyDown={stageKeys}>
          {phase !== "ok" && <Img name={poster(product, tpl)} alt="" eager className="poster" />}
          <canvas ref={cv} style={{ opacity: phase === "ok" ? 1 : 0 }} />
        </div>
        {phase === "load" && <p className="load" role="status">{T.loading}<progress max={1} value={prog || undefined} /></p>}
        {phase === "no3d" && <p className="load" role="status">{T.no3d}</p>}
        <div className="st-tools"><button onClick={() => step(-1)} disabled={hi.i <= 0}>{T.undo}</button><button onClick={() => step(1)} disabled={hi.i >= hi.n - 1}>{T.redo}</button></div>
        {phase === "ok" && <div className="st-views">{(["front", "thumb", "back", "side", "top"] as View[]).map((v) => <button key={v} onClick={() => sc.current?.view(v)}>{VN[v]}</button>)}<button onClick={() => sc.current?.zoom(0.82)} aria-label={T.zin}>+</button><button onClick={() => sc.current?.zoom(1.22)} aria-label={T.zout}>−</button><button onClick={() => sc.current?.view("front")}>{T.reset}</button></div>}
        <p className="st-note">{T.demo}</p>
      </div>
      <div className="panel">
        <div className="tabs" role="tablist" ref={tabs} onKeyDown={tabKeys}>{(["base", "colors", "print", "done"] as Tab[]).map((x) => <button key={x} id={`t-${x}`} role="tab" aria-selected={tab === x} aria-controls="lab-panel" tabIndex={tab === x ? 0 : -1} onClick={() => setTab(x)}>{T.tabs[x]}</button>)}</div>
        <div className="pn" id="lab-panel" role="tabpanel" aria-labelledby={`t-${tab}`}>
          {tab === "base" && <>
            <div><h2>{T.start}</h2><div className="tpls">{Object.entries(TPL).map(([k, f]) => <button key={k} aria-pressed={tpl === k} onClick={() => { setTpl(k); setEl(null); change((x) => ({ ...f(), oz: x.oz, closure: x.closure, size: x.size, size2: x.size2, material: x.material, notes: x.notes })); }}><Img name={poster(product, k)} alt="" /><span>{f().name}</span></button>)}</div></div>
            {glove ? <>
              <Radio name="oz" legend={T.oz} opts={OUNCES} val={d.oz as (typeof OUNCES)[number]} label={(v) => `${v} OZ`} on={(oz) => change((x) => ({ ...x, oz }))} /><p className="small">{T.ozNote}</p>
              <Radio name="closure" legend={T.closure} opts={["lace", "velcro"] as const} val={d.closure} label={(v) => T[v]} on={(closure) => { change((x) => ({ ...x, closure })); if (part === "laces" || part === "strap") setPart(closure === "lace" ? "laces" : "strap"); sc.current?.view(closure === "lace" ? "back" : "front"); }} />
            </> : <>
              <Radio name="size" legend={def.sizing === "two" ? T.size1 : T.size} opts={SIZES} val={d.size} label={(v) => v} on={(size) => change((x) => ({ ...x, size }))} />
              {def.sizing === "two" && <Radio name="size2" legend={T.size2} opts={SIZES} val={d.size2} label={(v) => v} on={(size2) => change((x) => ({ ...x, size2 }))} />}
            </>}
            <Radio name="material" legend={T.material} opts={Object.keys(def.materials)} val={d.material} label={(v) => def.materials[v][l]} on={(material) => change((x) => ({ ...x, material }))} />
          </>}
          {tab === "colors" && <>
            <fieldset className="parts"><legend>{T.part}: {def.parts[part][l]}</legend><div>{visibleParts(d).map((p) => <label key={p}><input type="radio" name="part" checked={p === part} onChange={() => { setPart(p); sc.current?.flash(p); sc.current?.view(["laces", "palm", "back"].includes(p) ? "back" : ["thumb", "side", "sleevel"].includes(p) ? "thumb" : p === "sleever" ? "side" : "front"); }} /><span><i style={{ background: d.parts[p].hex }} />{def.parts[p][l]}</span></label>)}</div></fieldset>
            <ColorPicker hex={d.parts[part].hex} onChange={setColor} onMetal={def.fin.includes(part) ? () => setFin("metallic") : undefined} />
            {def.fin.includes(part) && <><Radio name="fin" legend={T.finish} opts={FINISHES} val={d.parts[part].finish} label={(v) => def.finName?.[v]?.[l] ?? T.fin[v]} on={setFin} /><button className="btn ghost" onClick={() => change((x) => ({ ...x, parts: { ...x.parts, ...Object.fromEntries(def.fin.map((p) => [p, x.parts[part]])) } }))}>{T.applyAll}</button></>}
          </>}
          {tab === "print" && <>
            <div className="adders"><button onClick={() => addEl("text", { text: l === "nl" ? "JOUW NAAM" : "YOUR NAME", font: "Anton" })} disabled={d.els.length > 11}>{T.addText}</button><button onClick={() => addEl("flag", { flag: "nl", ...(glove ? { scale: 0.7 } : {}) })} disabled={d.els.length > 11}>{T.addFlag}</button><button onClick={() => addEl(glove ? "logo" : "lockup")} disabled={d.els.length > 11}>{T.addLogo}</button><button onClick={() => addEl("patch", { scale: 0.78, color: "#c9c9c9" })} disabled={d.els.length > 11}>{T.addPatch}</button>
              <label className="up"><input id="up" type="file" accept=".png,.jpg,.jpeg,.svg" disabled={d.els.length > 11} onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} /><span>{T.addImg}</span></label></div>
            {upErr ? <p className="err" role="alert">{T[upErr]}</p> : <p className="small">{d.els.length > 11 ? T.max : T.upHelp}</p>}
            {d.els.length ? <ul className="els" aria-label={T.sel}>{d.els.map((e) => <li key={e.id}><button aria-pressed={e.id === elId} onClick={() => { setEl(e.id); look(e.zone); }}><strong>{e.text || e.image?.name || (e.flag ? `${T.kinds.flag} ${e.flag.toUpperCase()}` : T.kinds[e.kind])}</strong><span>{def.zones[e.zone].name[l]}</span></button></li>)}</ul> : <p>{T.none}</p>}
            {el && <div className="eled">
              <Radio name="zone" legend={T.zone} opts={Object.keys(def.zones)} val={el.zone} label={(z) => def.zones[z].name[l]} on={(zone) => { setE({ zone, x: 0, y: 0 }); look(zone); }} />
              {el.kind === "text" && <><label className="fl">{T.text}<input id="el-text" value={el.text ?? ""} maxLength={24} onChange={(e) => setE({ text: e.target.value }, false)} /></label><label className="fl">{T.font}<select id="el-font" value={el.font} onChange={(e) => setE({ font: e.target.value })}>{FONTS.map((f) => <option key={f} value={f}>{f.replace(" Variable", "")}</option>)}</select></label></>}
              {el.kind === "flag" && <label className="fl">{T.flagL}<select id="el-flag" value={el.flag} onChange={(e) => setE({ flag: e.target.value })}>{FLAGS.map((c) => <option key={c} value={c}>{new Intl.DisplayNames([l], { type: "region" }).of(c.toUpperCase())}</option>)}</select></label>}
              <Pad aspect={def.zones[el.zone].aspect ?? 1} el={el} label={T.drag} onMove={setE} />
              {([["scale", 0.1, 1.1], ["rot", -180, 180], ["x", -0.45, 0.45], ["y", -0.45, 0.45]] as const).map(([k, a, b]) => <label key={k} className="sl">{T[k]}<input id={"el-" + k} type="range" min={a} max={b} step={k === "rot" ? 1 : 0.01} value={el[k]} onChange={(e) => setE({ [k]: +e.target.value }, false)} /><output>{k === "rot" ? `${Math.round(el.rot)}°` : `${(el[k] * def.zones[el.zone].cm * (k === "y" ? def.zones[el.zone].aspect ?? 1 : 1)).toLocaleString(l, { maximumFractionDigits: 1 })} cm`}</output></label>)}
              {(el.kind !== "flag" && el.kind !== "image") && <ColorPicker key={el.id} hex={el.color} onChange={(color, done) => setE({ color }, done)} />}
              <button className="btn ghost" onClick={() => { change((x) => ({ ...x, els: x.els.filter((e) => e.id !== el.id) })); setEl(null); }}>{T.del}</button>
            </div>}
          </>}
          {tab === "done" && <>
            <label className="fl">{T.name}<input id="d-name" value={d.name} maxLength={40} onChange={(e) => change((x) => ({ ...x, name: e.target.value }), false)} /></label>
            <label className="fl">{T.notes}<textarea id="d-notes" rows={3} value={d.notes} maxLength={500} onChange={(e) => change((x) => ({ ...x, notes: e.target.value }), false)} /></label>
            {block.length > 0 ? <div className="err" role="alert"><strong>{T.blocked}</strong><ul>{block.map((i, k) => <li key={k}>{T.issue(i, def)}</li>)}</ul></div> : <p className="ok">{T.okAll}</p>}
            {warn.length > 0 && <ul className="warns">{warn.map((i, k) => <li key={k}>{T.issue(i, def)}</li>)}</ul>}
            <dl className="specs">{priceLines(d).map((x) => <div key={x.key}><dt>{(T.lines as Record<string, string>)[x.key]}{x.n > 1 ? ` (${x.n})` : ""}</dt><dd>{money(x.cents, l)}</dd></div>)}</dl>
            <p className="small">{T.priceN} {T.lead}</p>
            <div className="btns"><button className="btn ghost" onClick={save}>{T.save}</button><button className="btn ghost" onClick={share}>{pf.shareUrl ? T.shareL : T.share}</button>{pf.save && phase === "ok" && <button className="btn ghost" onClick={download}>{T.dl}</button>}</div>
            {msg && <p className="ok" role="status">{msg}</p>}{msg === T.copyNo && <textarea readOnly className="code" rows={3} value={encode(d)} onFocus={(e) => e.target.select()} />}{st.failed && <p className="err" role="alert">{t.storageFail}</p>}
            <div className="inl"><input id="d-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder={T.loadPh} aria-label={T.loadPh} /><button className="btn ghost" onClick={loadCode} disabled={!code.trim()}>{T.load}</button></div>
          </>}
        </div>
        <div className="buy"><p><small>{T.priceT}</small><strong data-testid="price">{money(price(d), l)}</strong></p><button className="btn pink" disabled={busy} onClick={() => (block.length ? setTab("done") : void toCart())} data-testid="lab-add">{T.add}</button></div>
      </div>
    </div></>
  );
}

function Pad({ el, onMove, label, aspect }: { aspect: number; el: El; onMove: (p: Partial<El>, done?: boolean) => void; label: string }) {
  const ref = useRef<HTMLDivElement>(null), off = useRef([0, 0]);
  const at = (e: PointerEvent) => { const b = ref.current!.getBoundingClientRect(); return [(e.clientX - b.left) / b.width - 0.5, 0.5 - (e.clientY - b.top) / b.height]; };
  const lim = (n: number) => Math.round(Math.max(-0.45, Math.min(0.45, n)) * 100) / 100;
  return <div className="pad" ref={ref} style={{ aspectRatio: 1 / aspect }}><span className="sr">{label}</span><div className="pad-el" aria-hidden style={{ left: `${(el.x + 0.5) * 100}%`, top: `${(0.5 - el.y) * 100}%`, width: `${el.scale * 100}%`, transform: `translate(-50%,-50%) rotate(${-el.rot}deg)` }}
    onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); const p = at(e); off.current = [p[0] - el.x, p[1] - el.y]; }} onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) { const p = at(e); onMove({ x: lim(p[0] - off.current[0]), y: lim(p[1] - off.current[1]) }, false); } }}>{label}</div></div>;
}

function Radio<V extends string | number>({ name, legend, opts, val, label, on }: { name: string; legend: string; opts: readonly V[]; val: V; label: (v: V) => string; on: (v: V) => void }) {
  return <fieldset><legend>{legend}</legend><div className="opts">{opts.map((o) => <label key={o} className="sz"><input type="radio" name={name} checked={o === val} onChange={() => on(o)} /><span>{label(o)}</span></label>)}</div></fieldset>;
}
