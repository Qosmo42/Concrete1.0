"use client";
import { useEffect, useRef, type ReactNode } from "react";
import type { Offer, Product, StoreId } from "@/lib/types";
import { useStore } from "./store";
import prices from "@/lib/prices-date.json";
import { ProductArt } from "./art";

export const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
export const priceText = (p: Product) => p.price === null ? "Price to confirm" : `${p.priceBasis === "estimate" ? "About " : ""}${rupees(p.price)}`;
export const stepWord = { cleanser: "Face wash", toner: "Toner", treatment: "Serum", moisturiser: "Moisturiser", sunscreen: "Sunscreen" } as const;
const skinWord = (p: Product) => p.skin.length === 4 ? "All skin types" : p.skin.map((s, i) => (i ? s : s[0].toUpperCase() + s.slice(1))).join(", ") + " skin";

const storeName: Record<StoreId, string> = { amazon: "Amazon", flipkart: "Flipkart", myntra: "Myntra", nykaa: "Nykaa", tira: "Tira" };
const searchAt: Record<"nykaa" | "tira", (q: string) => string> = {
  nykaa: (q) => `https://www.nykaa.com/search/result/?q=${encodeURIComponent(q)}`,
  tira: (q) => `https://www.tirabeauty.com/products/?q=${encodeURIComponent(q)}`,
};
const Out = ({ href, className, children }: { href: string; className?: string; children: ReactNode }) => <a href={href} className={className} target="_blank" rel="noopener noreferrer nofollow">{children}<span className="sr"> (opens the store in a new tab)</span></a>;
const bestOffer = (p: Product): Offer | undefined => p.offers?.find((o) => o.how === "checked");

/** One line for cards: straight to the cheapest store we checked. */
export function BestBuy({ product }: { product: Product }) {
  const { draft } = useStore();
  const best = bestOffer(product);
  if (!best || draft.age === "a12") return null;
  return <Out href={best.url} className="best">{rupees(best.price)} at {storeName[best.store]}</Out>;
}

export function WhereToBuy({ product, checkedOn }: { product: Product; checkedOn: string }) {
  const { draft } = useStore();
  if (draft.age === "a12") return <p>Ask a parent or guardian to look at this with you before buying anything.</p>;
  const checked = (product.offers ?? []).filter((o) => o.how === "checked"), seen = (product.offers ?? []).filter((o) => o.how === "search");
  const [best, ...rest] = checked;
  const day = new Date(checkedOn).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const tie = rest.filter((o) => o.price === best?.price);
  return (
    <div className="buy">
      {best && <Out href={best.url} className="btn">{rupees(best.price)} at {storeName[best.store]}</Out>}
      {best && <p>{checked.length === 1 ? `The only store of the three we checked with this exact size, ${product.size}.` : tie.length ? `Lowest we found for ${product.size}, the same as ${tie.map((o) => storeName[o.store]).join(" and ")}.` : `Lowest we found for ${product.size}.`}</p>}
      <ul>
        {rest.map((o) => <li key={o.store}><Out href={o.url}>{storeName[o.store]}</Out><span>{rupees(o.price)}</span></li>)}
        {(["nykaa", "tira"] as const).map((s) => { const o = seen.find((x) => x.store === s); return <li key={s}><Out href={o?.url ?? searchAt[s](`${product.brand} ${product.name}`)}>{storeName[s]}</Out><span>{o ? `${rupees(o.price)} when last seen` : "Look it up"}</span></li>; })}
      </ul>
      <p className="small">{best ? `Amazon, Flipkart and Myntra checked on ${day}. ` : ""}Nykaa and Tira don't allow automatic checks, so compare those yourself. Prices change often. Check the seller before you pay.</p>
    </div>
  );
}

/** A pin on the discovery wall. Opens the full story. */
export function Pin({ product, shape, why, onOpen }: { product: Product; shape: string; why?: string; onOpen: () => void }) {
  return (
    <button className={`pin ${shape}`} onClick={onOpen} aria-label={`${product.brand} ${product.name}. See details`}>
      <span className="pin-art"><ProductArt product={product} />
        <span className="pin-over"><strong>{product.ingredients.filter((i) => i.name !== "UV filters").map((i) => i.name).join(", ") || "UV filters"}</strong><span>{skinWord(product)}</span><u>See how to use it</u></span>
      </span>
      <span className="pin-text"><span className="pin-brand">{product.brand}<em>{priceText(product)}</em></span><span className="pin-name">{product.name}</span><span className="small">{product.purpose}</span>{why && <span className="why">{why}</span>}</span>
    </button>
  );
}

export function ProductDialog({ product, reasons, onClose }: { product: Product | null; reasons?: string[]; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (product) ref.current?.showModal(); else ref.current?.close(); }, [product]);
  return (
    <dialog ref={ref} className="sheet" onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }} aria-labelledby="sheet-title">
      {product && (
        <div className="sheet-in">
          <div className="sheet-art"><ProductArt product={product} sizes="40vw" /></div>
          <div className="sheet-body">
            <button className="linkish close" onClick={onClose}>Close</button>
            <p className="pin-brand">{product.brand}</p>
            <h2 id="sheet-title">{product.name}</h2>
            <p>{product.purpose}</p>
            {!!reasons?.length && <Block title="Why it's in your routine"><ul>{reasons.map((r) => <li key={r}>{r}</li>)}</ul></Block>}
            <Block title="Where to buy it"><WhereToBuy product={product} checkedOn={prices.checkedAt} /></Block>
            <Block title="How to use it"><p>{product.howTo}</p></Block>
            <Block title="What's inside"><dl>{product.ingredients.map((i) => <div key={i.name}><dt>{i.name}</dt><dd>{i.does}</dd></div>)}</dl></Block>
            <Block title="Good to know"><p>{skinWord(product)}. For ages {product.minAge} and up. Pack size compared: {product.size}.</p>
              <p className="small">The pack is our illustration. Real packaging may look a little different.</p></Block>
          </div>
        </div>
      )}
    </dialog>
  );
}
const Block = ({ title, children }: { title: string; children: ReactNode }) => <section className="block"><h3>{title}</h3>{children}</section>;
