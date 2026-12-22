"use client";
import { useMemo, useState } from "react";
import { allItems, COLLECTIONS, inCollection, MAIL, product, type Product, type Variant } from "@/lib/catalog";
import { CUSTOM, poster, type CustomId } from "@/lib/design";
import { money } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import { Img, To, useGo, usePlatform, useT } from "./platform";

export function Crumbs({ items }: { items: { label: string; r?: Parameters<typeof To>[0]["r"] }[] }) {
  return <nav className="crumbs" aria-label="Breadcrumb"><ol><li><To r={{ k: "home" }}>Home</To></li>{items.map((x) => <li key={x.label}>{x.r ? <To r={x.r}>{x.label}</To> : <span aria-current="page">{x.label}</span>}</li>)}</ol></nav>;
}
export function Card({ p, v, eager }: { p: Product; v: Variant; eager?: boolean }) {
  const { t, l } = useT(), tag = !p.inStock ? t.soldOut : v.tags?.includes("limited") ? "Limited" : v.tags?.includes("new") ? (l === "nl" ? "Nieuw" : "New") : null;
  return (
    <To className="card" r={{ k: "product", id: p.id, v: v.id }}>
      <span className="card-img"><Img name={v.image} alt={`${p.name}, ${v.color[l]}`} eager={eager} />{tag && <em>{tag}</em>}</span>
      <span className="card-tx"><strong>{p.name}</strong><span>{money(p.cents, l)}</span><small>{v.color[l]}</small></span>
    </To>
  );
}

const SHOP = { name: { nl: "Shop", en: "Shop" }, intro: { nl: "Alles van IIBXNG op één plek.", en: "Everything by IIBXNG in one place." } };
/** id "all" is het complete overzicht achter Shop in de hoofdnavigatie. */
export function Listing({ id }: { id: string }) {
  const c = COLLECTIONS.find((x) => x.id === id) ?? SHOP, { t, l } = useT(), base = useMemo(() => (id === "all" ? allItems() : inCollection(id)), [id]);
  const [f, setF] = useState({ color: "", size: "", type: "", stock: false, max: 0, sort: "rec" });
  const uniq = (a: string[]) => [...new Set(a)], top = Math.ceil(Math.max(0, ...base.map((x) => x.p.cents)) / 100), low = Math.floor(Math.min(...base.map((x) => x.p.cents)) / 100);
  const list = base.filter(({ p, v }) => (!f.color || v.color[l] === f.color) && (!f.size || (p.inStock && p.sizes.includes(f.size))) && (!f.type || p.type[l] === f.type) && (!f.stock || p.inStock) && (!f.max || p.cents <= f.max * 100))
    .sort((a, b) => (f.sort === "low" ? a.p.cents - b.p.cents : f.sort === "high" ? b.p.cents - a.p.cents : f.sort === "name" ? a.p.name.localeCompare(b.p.name) : 0));
  const sel = (k: "color" | "size" | "type", label: string, opts: string[]) => opts.length > 1 && (
    <label key={k}>{label}<select id={`f-${k}`} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })}><option value="">{l === "nl" ? "Alle" : "All"}</option>{opts.map((o) => <option key={o}>{o}</option>)}</select></label>);
  const dirty = f.color || f.size || f.type || f.stock || f.max;
  return (
    <div className="wrap page">
      <Crumbs items={[{ label: c.name[l] }]} />
      <header className="title"><h1>{c.name[l]}</h1><p>{c.intro[l]}</p></header>
      {id !== "limited" && <nav className="chips" aria-label={t.shop}><ul><li><To r={{ k: "page", id: "shop" }} aria-current={id === "all" ? "page" : undefined}>{t.shopAll}</To></li>{COLLECTIONS.map((x) => <li key={x.id}><To r={{ k: "col", id: x.id }} aria-current={x.id === id ? "page" : undefined}>{x.name[l]}</To></li>)}</ul></nav>}
      {!base.length ? (
        <section className="soon"><h2>{t.emptyCol}</h2><p>{t.emptyColText}</p><p className="btns"><a className="btn" href={`mailto:${MAIL}?subject=${encodeURIComponent(c.name[l])}`}>{t.mailUs}</a><To className="btn ghost" r={{ k: "page", id: "gyms" }}>{t.gyms}</To></p><p className="small">{MAIL}</p></section>
      ) : (<>
        <div className="filters" role="group" aria-label={t.filter}>
          {sel("type", t.type, uniq(base.map((x) => x.p.type[l])))}{sel("color", t.color, uniq(base.map((x) => x.v.color[l])))}{sel("size", base.every((x) => x.p.sizeLabel === "weight") ? t.weight : t.size, uniq(base.flatMap((x) => x.p.sizes)))}
          {top > low + 1 && <label>{t.price}<span className="rng"><input id="f-max" type="range" min={low + 1} max={top} value={f.max || top} onChange={(e) => setF({ ...f, max: +e.target.value === top ? 0 : +e.target.value })} /><output>{money((f.max || top) * 100, l).replace(/[,.]00$/, "")}</output></span></label>}
          <label>{t.sort}<select id="f-sort" value={f.sort} onChange={(e) => setF({ ...f, sort: e.target.value })}><option value="rec">{t.sortRec}</option><option value="low">{t.sortLow}</option><option value="high">{t.sortHigh}</option><option value="name">{t.sortName}</option></select></label>
          <label className="chk"><input id="f-stock" type="checkbox" checked={f.stock} onChange={(e) => setF({ ...f, stock: e.target.checked })} />{t.inStock}</label>
        </div>
        <p className="small" role="status">{list.length} {list.length === 1 ? t.item : t.items}</p>
        {list.length ? <div className="grid">{list.map(({ p, v }, i) => <Card key={p.id + v.id} p={p} v={v} eager={i < 3} />)}</div>
          : <div className="soon"><p>{t.noMatch}</p></div>}
        {dirty ? <button className="btn ghost" onClick={() => setF({ color: "", size: "", type: "", stock: false, max: 0, sort: f.sort })}>{t.reset}</button> : null}
      </>)}
      {LABS[id] && <LabBanner id={LABS[id]} />}
    </div>
  );
}
const LABS: Record<string, CustomId> = { all: "gloves", boxing: "gloves", gloves: "gloves", shorts: "shorts", competition: "shirt", tracksuits: "tracksuit", jackets: "varsity", apparel: "tracksuit" };
export function LabBanner({ id = "gloves" }: { id?: CustomId }) {
  const { l, nl } = useT(), c = CUSTOM[id];
  return <section className="labcta"><div><h2>{nl ? "Liever je eigen kleuren?" : "Want your own colours?"}</h2><p>{nl ? "Kies per onderdeel een kleur en afwerking, voeg je naam en logo toe en bekijk het resultaat rondom in 3D." : "Pick a colour and finish for every part, add your name and logo, and view the result from all sides in 3D."}</p><To className="btn light" r={{ k: "lab", id }}>{nl ? `Ontwerp je ${c.one.nl.replace("Custom ", "")}` : `Design your ${c.one.en.replace("Custom ", "")}`}</To></div><Img name={poster(id, "black")} alt={c.one[l]} /></section>;
}

export function ProductPage({ id, v: vid }: { id: string; v?: string }) {
  const p = product(id)!, { t, l, nl } = useT(), go = useGo(), s = useStore(), { locale } = usePlatform();
  const v = p.variants.find((x) => x.id === vid) ?? p.variants[0], [size, setSize] = useState(p.sizes[Math.min(1, p.sizes.length - 1)]);
  const rest = allItems().filter((x) => x.p.id !== id && x.p.inStock), also = [...rest.filter((x) => x.v === x.p.variants[0]), ...rest.filter((x) => x.v !== x.p.variants[0])].slice(0, 3), main = COLLECTIONS.find((c) => p.collections.includes(c.id) && c.group !== "main")!;
  return (
    <div className="wrap page">
      <Crumbs items={[{ label: main.name[l], r: { k: "col", id: main.id } }, { label: p.name }]} />
      <div className="pdp">
        <div className="pdp-img"><Img key={v.image} name={v.image} alt={`${p.name}, ${v.color[l]}`} eager /></div>
        <div className="pdp-tx">
          <h1>{p.name}</h1>
          <p className="price">{money(p.cents, l)} <small>{t.vat}</small></p>
          <p className={p.inStock ? "stock" : "stock out"}>{p.inStock ? t.inStock : t.soldOut}</p>
          <p>{p.blurb[l]}</p>
          {p.variants.length > 1 && <fieldset><legend>{t.color}: {v.color[l]}</legend><div className="opts">{p.variants.map((x) => (
            <label key={x.id} className="sw" title={x.color[l]}><input type="radio" name="color" checked={x.id === v.id} onChange={() => go({ k: "product", id, v: x.id })} /><span style={{ background: x.hex2 ? `linear-gradient(135deg, ${x.hex} 50%, ${x.hex2} 50%)` : x.hex }} /><i>{x.color[l]}</i></label>))}</div></fieldset>}
          {p.inStock ? (<>
            <fieldset><legend>{p.sizeLabel === "weight" ? t.weight : t.size}: {size}</legend><div className="opts">{p.sizes.map((x) => <label key={x} className="sz"><input type="radio" name="size" checked={x === size} onChange={() => setSize(x)} /><span>{x}</span></label>)}</div></fieldset>
            <button className="btn wide" onClick={() => s.add(p.id, v.id, size)} data-testid="add">{t.add}</button>
            <p className="small">{t.shipNote}</p>
          </>) : <p className="soldbox">{t.soldText}<br /><a href={`mailto:${MAIL}?subject=${encodeURIComponent(p.name)}`}>{MAIL}</a></p>}
          <dl className="specs">{p.specs.map(([a, b]) => <div key={a[locale]}><dt>{a[l]}</dt><dd>{b[l]}</dd></div>)}</dl>
          {p.advice && <details><summary>{t.advice}</summary><p>{p.advice[l]}</p></details>}
          <details><summary>{t.info}</summary><p>{t.infoText}</p></details>
          {p.id === "pro-fight-gloves" && <p><To className="more" r={{ k: "page", id: "lab" }}>{nl ? "Of ontwerp je eigen handschoen" : "Or design your own glove"}</To></p>}
        </div>
      </div>
      <section className="sec"><h2>{t.also}</h2><div className="grid">{also.map((x) => <Card key={x.p.id + x.v.id} {...x} />)}</div></section>
    </div>
  );
}
