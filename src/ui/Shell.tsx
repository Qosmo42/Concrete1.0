"use client";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { allItems, COLLECTIONS, MAIL, FREE_FROM, product } from "@/lib/catalog";
import { money, LOCALES } from "@/lib/i18n";
import { path, type Route } from "@/lib/routes";
import { subtotal, unit, useStore, isFree, type CartLine } from "@/lib/store";
import { Img, To, useGo, usePlatform, useT } from "./platform";
import { LOGO } from "./logo";
import { CUSTOM, sizeText } from "@/lib/design";

export const Mark = ({ word }: { word?: boolean }) => (
  <span className="logo" role="img" aria-label="IIBXNG">
    <svg viewBox={LOGO.mark.vb} aria-hidden><path d={LOGO.mark.d} /></svg>
    {word && <svg className="word" viewBox={LOGO.word.vb} aria-hidden><path d={LOGO.word.d} /></svg>}
  </span>
);
const Icon = ({ d }: { d: string }) => <svg className="ic" viewBox="0 0 24 24" aria-hidden><path d={d} /></svg>;
const I = { search: "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM15.5 15.5 20 20", bag: "M5 8h14l1 12H4L5 8ZM9 8V6a3 3 0 0 1 6 0v2", menu: "M4 7h16M4 12h16M4 17h16", x: "M6 6l12 12M18 6 6 18" };

/** Modaal paneel: focus blijft binnen, Escape sluit, focus keert terug. */
export function Sheet({ open, onClose, label, side = "right", children }: { open: boolean; onClose: () => void; label: string; side?: "right" | "top"; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  return (
    <dialog ref={ref} className={`sheet ${side}`} aria-label={label} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()}>
      {open && <div className="sheet-in">{children}</div>}
    </dialog>
  );
}
function SheetHead({ title, onClose }: { title: string; onClose: () => void }) {
  const { t } = useT();
  return <div className="sheet-head"><h2>{title}</h2><button className="icon" onClick={onClose} aria-label={t.close}><Icon d={I.x} /></button></div>;
}

export function LineView({ line, edit = true }: { line: CartLine; edit?: boolean }) {
  const { qty } = useStore(), { t, l } = useT();
  const p = line.kind === "std" ? product(line.pid)! : null, v = line.kind === "std" ? p!.variants.find((x) => x.id === line.vid)! : null;
  const name = line.kind === "std" ? p!.name : line.design.name || CUSTOM[line.design.product].one[l];
  return (
    <li className="line">
      <div className="line-img">{v ? <Img name={v.image} alt={`${name}, ${v.color[l]}`} /> : line.kind === "custom" && line.views.front ? <img src={line.views.front} alt={name} /> : <Mark />}</div>{/* eslint-disable-line @next/next/no-img-element */}
      <div className="line-tx">
        <strong>{name}</strong>
        <span>{line.kind === "std" ? `${v!.color[l]}, ${line.size}` : `${CUSTOM[line.design.product].one[l]}, ${sizeText(line.design, l)}`}</span>
        <span>{money(unit(line) * line.qty, l)}</span>
        {edit ? (
          <div className="line-act">
            <button className="step" onClick={() => qty(line.key, line.qty - 1)} aria-label={`${t.less}: ${name}`}>−</button><span aria-live="polite">{line.qty}</span>
            <button className="step" onClick={() => qty(line.key, line.qty + 1)} aria-label={`${t.more}: ${name}`}>+</button>
            <button className="link" onClick={() => qty(line.key, 0)}>{t.remove}</button>
          </div>
        ) : <span>{line.qty} ×</span>}
      </div>
    </li>
  );
}

function Cart() {
  const s = useStore(), { t, l } = useT(), go = useGo(), sum = subtotal(s.cart), close = () => s.setOpen(false);
  return (
    <Sheet open={s.open} onClose={close} label={t.cart}>
      <SheetHead title={t.cart} onClose={close} />
      {!s.cart.length ? (
        <div className="sheet-body empty"><p>{t.emptyCart}</p><button className="btn" onClick={() => { close(); go({ k: "col", id: "gloves" }); }}>{t.toShop}</button></div>
      ) : (<>
        <ul className="sheet-body lines">{s.cart.map((x) => <LineView key={x.key} line={x} />)}</ul>
        <div className="sheet-foot">
          {s.failed && <p className="err" role="alert">{t.storageFail}</p>}
          <p className="small">{isFree(sum) ? t.freeYes : t.freeNo.replace("{x}", money(FREE_FROM - sum, l))}</p>
          <p className="row total"><span>{t.subtotal}</span><span>{money(sum, l)}</span></p>
          <button className="btn wide" onClick={() => { close(); go({ k: "page", id: "checkout" }); }}>{t.checkout}</button>
        </div>
      </>)}
    </Sheet>
  );
}

function Search({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, l } = useT(), [q, setQ] = useState("");
  const hits = useMemo(() => {
    const w = q.toLowerCase().trim().split(/\s+/).filter(Boolean);
    return allItems().filter(({ p, v }) => { const s = `${p.name} ${Object.values(p.type).join(" ")} ${Object.values(v.color).join(" ")} ${p.collections.map((c) => COLLECTIONS.find((x) => x.id === c)?.name[l]).join(" ")}`.toLowerCase(); return w.every((x) => s.includes(x)); });
  }, [q, l]);
  return (
    <Sheet open={open} onClose={onClose} label={t.search} side="top">
      <div className="wrap search">
        <div className="search-bar"><input id="q" type="search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.searchPh} aria-label={t.searchPh} /><button className="icon" onClick={onClose} aria-label={t.close}><Icon d={I.x} /></button></div>
        <p className="sr" role="status">{hits.length} {t.items}</p>
        {hits.length ? <ul className="hits">{hits.map(({ p, v }) => (
          <li key={p.id + v.id}><To r={{ k: "product", id: p.id, v: v.id }} onClick={onClose}><Img name={v.image} alt="" /><span><strong>{p.name}</strong>{v.color[l]}</span><span>{money(p.cents, l)}</span></To></li>
        ))}</ul> : <p>{t.noHits}</p>}
      </div>
    </Sheet>
  );
}

function Lang() {
  const { locale, href, route, Link } = usePlatform(), { t } = useT();
  return <nav className="lang" aria-label={t.lang}>{LOCALES.map((x) => <Link key={x} href={href(path(route, x), x)} hrefLang={x} lang={x} aria-current={x === locale ? "true" : undefined}>{x.toUpperCase()}</Link>)}</nav>;
}

export function Shell({ children }: { children: ReactNode }) {
  const { t, l } = useT(), s = useStore(), { route } = usePlatform(), [menu, setMenu] = useState(false), [find, setFind] = useState(false);
  const key = route.k === "product" ? `product-${route.id}` : JSON.stringify(route), col = (g: string) => COLLECTIONS.filter((c) => c.group === g), first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } scrollTo(0, 0); document.getElementById("main")?.focus({ preventScroll: true }); }, [key]);
  const links = (cs: typeof COLLECTIONS, onClick?: () => void) => cs.map((c) => <li key={c.id}><To r={{ k: "col", id: c.id }} onClick={onClick} aria-current={route.k === "col" && route.id === c.id ? "page" : undefined}>{c.name[l]}</To></li>);
  const main: [Route, string, boolean][] = [
    [{ k: "home" }, t.homeN, route.k === "home"],
    [{ k: "page", id: "shop" }, t.shop, (route.k === "page" && route.id === "shop") || route.k === "product" || (route.k === "col" && route.id !== "limited")],
    [{ k: "col", id: "limited" }, "Limited Editions", route.k === "col" && route.id === "limited"],
    [{ k: "page", id: "mine" }, t.mine, route.k === "page" && route.id === "mine"],
    [{ k: "page", id: "lab" }, t.customize, route.k === "lab" || (route.k === "page" && route.id === "lab")],
    [{ k: "page", id: "about" }, t.about, route.k === "page" && route.id === "about"],
  ];
  const primary = main.map(([r, n, on], i) => <li key={n} className={i === 3 ? "my" : i === 0 ? "h" : undefined}><To r={r} aria-current={on ? "page" : undefined}>{i === 3 && <svg viewBox={LOGO.mark.vb} aria-hidden><path d={LOGO.mark.d} /></svg>}{n}{i === 3 && s.saved.length > 0 && <b aria-label={`(${s.saved.length})`}>{s.saved.length}</b>}</To></li>);
  const pages = (onClick?: () => void) => (["gyms", "team", "about", "contact", "service"] as const).map((id) => <li key={id}><To r={{ k: "page", id }} onClick={onClick}>{t[id]}</To></li>);
  return (<>
    <a className="skiplink" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }}>{t.skip}</a>
    <p className="demo">{t.demo}</p>
    <header className="head"><div className="wrap">
      <To r={{ k: "home" }} aria-label="IIBXNG home"><Mark word /></To>
      <nav className="nav" aria-label={t.menu}><ul>{primary}</ul></nav>
      <div className="tools"><Lang />
        <button className="icon" onClick={() => setFind(true)} aria-label={t.search}><Icon d={I.search} /></button>
        <button className="icon" onClick={() => s.setOpen(true)} aria-label={`${t.cart}, ${s.count} ${s.count === 1 ? t.item : t.items}`}><Icon d={I.bag} />{s.count > 0 && <b className="count">{s.count}</b>}</button>
        <button className="icon" onClick={() => setMenu(true)} aria-label={t.menu}><Icon d={I.menu} /></button>
      </div>
    </div>
      {/* Op mobiel staan dezelfde hoofdcategorieën direct onder het logo, niet achter het menu. */}
      <nav className="strip" aria-label={t.shop}><ul>{primary}</ul></nav>
    </header>
    <main id="main" tabIndex={-1} key={key}>{children}</main>
    <footer className="foot"><div className="wrap">
      <p className="slogan">Warriors Always Overcome A Mountain.</p>
      <div className="foot-g">
        <div><Mark word /><p>Premium boxing &amp; lifestyle, Rotterdam.</p><p><a href={`mailto:${MAIL}`}>{MAIL}</a></p></div>
        <div><h2>{t.shop}</h2><ul>{links(col("main"))}</ul><h2>{t.customize}</h2><ul><li><To r={{ k: "page", id: "mine" }}>{t.mine}</To></li><li><To r={{ k: "page", id: "lab" }}>{t.lab}</To></li></ul></div>
        <div><h2>Boxing</h2><ul>{links(col("boxing"))}</ul></div>
        <div><h2>Apparel</h2><ul>{links(col("apparel"))}</ul></div>
        <div><h2>IIBXNG</h2><ul>{pages()}<li><a href="https://instagram.com/iibxng_" rel="noopener">Instagram</a></li><li><a href="https://www.tiktok.com/@iibxng" rel="noopener">TikTok</a></li></ul></div>
      </div>
      <p className="small">© 2026 IIBXNG</p>
    </div></footer>
    <Sheet open={menu} onClose={() => setMenu(false)} label={t.menu}>
      <SheetHead title={t.menu} onClose={() => setMenu(false)} />
      <nav className="sheet-body menu" aria-label={t.menu}>
        <ul className="big">{main.map(([r, n]) => <li key={n}><To r={r} onClick={() => setMenu(false)}>{n}</To></li>)}</ul>
        <ul>{links([...col("main").filter((c) => c.id !== "limited"), ...col("boxing"), ...col("apparel")], () => setMenu(false))}</ul><ul>{pages(() => setMenu(false))}</ul>
      </nav>
    </Sheet>
    <Cart /><Search open={find} onClose={() => setFind(false)} />
  </>);
}
