"use client";
import { useRef, useState } from "react";
import { check, CUSTOM, CUSTOM_IDS, defOf, OUNCES, poster, price, SIZES, templates, visibleParts, type CustomId, type Design } from "@/lib/design";
import { money } from "@/lib/i18n";
import { useStore, type Saved } from "@/lib/store";
import { Viewer, type ViewerHandle } from "@/lab/Viewer";
import { Products } from "./Pages";
import { To, useGo, usePlatform, useT } from "./platform";

export function Mine() {
  const s = useStore(), { t, l, nl } = useT(), [sel, setSel] = useState<string | null>(null), [only, setOnly] = useState<CustomId | "">(""), top = useRef<HTMLDivElement>(null);
  const kinds = CUSTOM_IDS.filter((k) => s.saved.some((x) => x.design.product === k)), list = s.saved.filter((x) => !only || x.design.product === only), cur = s.saved.find((x) => x.id === sel) ?? list[0] ?? s.saved[0];
  const show = (id: string) => { setSel(id); top.current?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); };
  return (<>
    <div className="mine" ref={top}><div className="wrap">
      <header className="mine-h"><div><h1>{t.mine}</h1><p>{cur ? t.browserOnly : nl ? "Hier komen je eigen ontwerpen te staan. Ontwerp, bewaar, pas aan en bestel wanneer je wilt." : "Your own designs will appear here. Design, save, edit and order whenever you like."}</p></div><a className="btn pink" href="#nieuw" onClick={(e) => { e.preventDefault(); const n = document.getElementById("nieuw")!; n.scrollIntoView({ block: "start" }); n.focus({ preventScroll: true }); }}>{t.newD}</a></header>
      {s.ready && (cur ? <Stage key={cur.id} item={cur} /> : <Sample />)}
    </div></div>
    {s.saved.length > 0 && <section className="wrap sec"><div className="row"><h2>{nl ? "Bewaard" : "Saved"} ({s.saved.length})</h2></div>
      {kinds.length > 1 && <div className="chips" role="group" aria-label={t.filter}><ul>{(["", ...kinds] as const).map((k) => <li key={k}><button aria-pressed={only === k} onClick={() => setOnly(k)}>{k ? CUSTOM[k].name[l] : t.allP}</button></li>)}</ul></div>}
      <div className="grid four">{list.map((x) => <article key={x.id} className="card des" aria-current={x.id === cur?.id ? "true" : undefined}><button className="card-img dark" onClick={() => show(x.id)} aria-label={`${t.look}: ${x.design.name || CUSTOM[x.design.product].one[l]}`}>{x.thumb && <img src={x.thumb} alt="" />}{/* eslint-disable-line @next/next/no-img-element */}<em>360°</em></button>
        <div className="card-tx"><strong>{x.design.name || CUSTOM[x.design.product].one[l]}</strong><span>{money(price(x.design), l)}</span><small>{CUSTOM[x.design.product].name[l]}</small></div><Acts item={x} /></article>)}</div></section>}
    <section className="make" id="nieuw" tabIndex={-1}><div className="wrap"><div className="make-h"><h2>{nl ? "Begin een nieuw ontwerp" : "Start a new design"}</h2><div><p>{nl ? "Kies een product. Je kunt altijd tussentijds opslaan." : "Choose a product. You can save at any time."}</p></div></div><Products /></div></section>
    <section className="wrap sec"><h2>{t.orders}</h2>{s.orders.length ? <ul className="plain">{s.orders.map((o) => <li key={o.id}><To className="more" r={{ k: "order", id: o.id }}>{o.id}</To> {money(o.total, l)}</li>)}</ul> : <p>{t.noOrders}</p>}</section>
  </>);
}

function Acts({ item }: { item: Saved }) {
  const s = useStore(), { t } = useT(), go = useGo(), [ask, setAsk] = useState(false);
  const edit = () => { try { sessionStorage.setItem("iibxng.open", item.id); } catch { /* opslag uit: de editor opent dan het laatste concept */ } go({ k: "lab", id: item.design.product }); };
  if (ask) return <div className="acts ask" role="alertdialog" aria-label={t.delQ}><span>{t.delQ}</span><button onClick={() => s.del(item.id)} autoFocus>{t.yes}</button><button onClick={() => setAsk(false)}>{t.no}</button></div>;
  return <div className="acts"><button onClick={edit}>{t.edit}</button><button onClick={() => s.dup(item.id)}>{t.dup}</button><button onClick={() => setAsk(true)}>{t.del}</button></div>;
}

function Stage({ item }: { item: Saved }) {
  const s = useStore(), { t, l, nl } = useT(), vw = useRef<ViewerHandle>(null), [busy, setBusy] = useState(false), [size, setSize] = useState<Partial<Design>>({});
  const d: Design = { ...item.design, ...size }, def = defOf(d), block = check(d).some((i) => i.level === "block");
  const order = async () => { setBusy(true); try { s.addCustom(d, (await vw.current?.views()) ?? {}); } finally { setBusy(false); } };
  const pick = (k: "oz" | "size" | "size2", label: string, opts: readonly (string | number)[]) => <label>{label}<select id={`m-${k}`} value={d[k]} onChange={(e) => setSize({ ...size, [k]: k === "oz" ? +e.target.value : e.target.value })}>{opts.map((o) => <option key={o} value={o}>{o}{k === "oz" ? " OZ" : ""}</option>)}</select></label>;
  return <section className="mst" aria-label={d.name || def.one[l]}><Viewer ref={vw} design={item.design} fallback={item.thumb} />
    <div className="mst-tx"><h2>{d.name || def.one[l]}</h2><p>{def.one[l]}, {def.materials[d.material][l].toLowerCase()}</p>
      <ul className="dots" aria-label={nl ? "Kleuren" : "Colours"}>{[...new Set(visibleParts(d).map((p) => d.parts[p].hex))].map((h) => <li key={h} title={h} style={{ background: h }} />)}</ul>
      <p className="price">{money(price(d), l)} <small>{nl ? "voorbeeldprijs" : "sample price"}</small></p>
      <div className="mst-s">{def.sizing === "oz" ? pick("oz", t.weight, OUNCES) : pick("size", def.sizing === "two" ? (nl ? "Maat jack" : "Jacket size") : t.size, SIZES)}{def.sizing === "two" && pick("size2", nl ? "Maat broek" : "Trouser size", SIZES)}</div>
      {block ? <p className="warn" role="status">{t.fixFirst}</p> : <button className="btn pink wide" onClick={order} disabled={busy} data-testid="mine-order">{t.order}</button>}
      <Acts item={item} /><p className="small">{t.changed}: {new Date(item.at).toLocaleDateString(nl ? "nl-NL" : "en-GB", { day: "numeric", month: "long", year: "numeric" })}</p></div></section>;
}

/** Voor wie nog niets bewaard heeft: een duidelijk gelabeld voorbeeld, geen lege pagina. */
function Sample() {
  const { nl, l } = useT(), { asset } = usePlatform(), [d] = useState(() => templates("shorts").black());
  return <section className="mst"><Viewer design={d} fallback={asset(`img/${poster("shorts", "black")}.webp`)} /><div className="mst-tx"><h2>{nl ? "Zo ziet jouw ontwerp er straks uit" : "This is how your design will look"}</h2><p>{nl ? "Dit is een voorbeeld. Draai het rond, kies je eigen kleuren en maak het van jou." : "This is an example. Spin it around, pick your own colours and make it yours."}</p>
    <ol><li>{nl ? "Kies een product en een stijl." : "Choose a product and a style."}</li><li>{nl ? "Pas kleuren, naam, vlag en logo's aan." : "Change colours, name, flag and logos."}</li><li>{nl ? "Bewaar het hier of bestel het direct." : "Save it here or order it right away."}</li></ol><To className="btn pink" r={{ k: "lab", id: "shorts" }}>{nl ? "Ontwerp dit broekje" : "Design these shorts"}</To><p className="small">{CUSTOM.shorts.one[l]}</p></div></section>;
}
