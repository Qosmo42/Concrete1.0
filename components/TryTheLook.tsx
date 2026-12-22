"use client";

import { useMemo, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Minus, Plus, ShoppingBag } from "lucide-react";
import { getProduct, products } from "@/data/products";
import { useCart } from "@/lib/store";
import { inr } from "@/lib/whatsapp";
import Reveal from "./Reveal";

const LOOK_SLUGS = [
  "meera-straight-cotton-kurti",
  "anokhi-chikankari-kurti",
  "radha-bandhani-kurti",
  "devika-chanderi-kurti",
  "jui-hand-block-kurti",
  "gauri-printed-kurti",
];

const PAIRINGS = [
  { name: "White Cotton Palazzo", sub: "Straight pants · all-day comfort", price: 499 },
  { name: "Contrast Cotton Dupatta", sub: "Mulmul · gold-edged", price: 349 },
  { name: "Handloom Juttis", sub: "Cushioned sole · festive ready", price: 599 },
];

export default function TryTheLook() {
  const add = useCart((s) => s.add);
  const looks = useMemo(
    () => LOOK_SLUGS.map(getProduct).filter(Boolean) as NonNullable<ReturnType<typeof getProduct>>[],
    []
  );
  const [sel, setSel] = useState(0);
  const [included, setIncluded] = useState<boolean[]>(PAIRINGS.map(() => true));
  const rowRef = useRef<HTMLDivElement>(null);

  const product = looks[sel] ?? products[0];
  const total =
    product.price + PAIRINGS.reduce((sum, p, i) => (included[i] ? sum + p.price : sum), 0);

  const scrollRow = (dir: 1 | -1) =>
    rowRef.current?.scrollBy({ left: dir * 360, behavior: "smooth" });

  const toggle = (i: number) =>
    setIncluded((prev) => prev.map((v, idx) => (idx === i ? !v : v)));

  const addFullLook = () => {
    const size = product.sizes.includes("M") ? "M" : product.sizes[0];
    add({
      slug: product.slug,
      name: product.name,
      price: product.price,
      size,
      qty: 1,
      image: product.image,
      color: product.color.name,
    });
  };

  if (!product) return null;

  return (
    <section className="container" id="looks" style={{ paddingBottom: "clamp(64px,9vw,120px)" }} aria-labelledby="look-heading">
      <Reveal className="section-head">
        <div>
          <span className="eyebrow">Styled head to toe</span>
          <h2 id="look-heading">Try the Look.</h2>
          <p>Six looks, styled the way we’d wear them. Tap a look, pick the pieces, add the full look to your bag.</p>
        </div>
        <div className="row-nav">
          <button className="arrow-btn" onClick={() => scrollRow(-1)} aria-label="Previous looks">
            <ChevronLeft size={19} />
          </button>
          <button className="arrow-btn" onClick={() => scrollRow(1)} aria-label="More looks">
            <ChevronRight size={19} />
          </button>
        </div>
      </Reveal>

      <div className="look-layout">
        <div>
            <div className="snap-row" ref={rowRef}>
              {looks.map((p, i) => (
                <button
                  key={p.slug}
                  className={`look-card${i === sel ? " selected" : ""}`}
                  onClick={() => setSel(i)}
                  aria-pressed={i === sel}
                  aria-label={`Look ${i + 1}: ${p.name}`}
                >
                  <span className="look-num">{String(i + 1).padStart(2, "0")} · {p.color.name}</span>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.image} alt={`${p.name} styled look`} loading="lazy" decoding="async" />
                </button>
              ))}
            </div>
          <p style={{ fontSize: 13, color: "var(--muted)", marginTop: 4 }}>
            {sel + 1} of {looks.length} — {product.name}
          </p>
        </div>

        <Reveal className="look-panel" delay={0.08}>
          <span className="eyebrow">Complete the look</span>
          <h3>{product.name}</h3>
          <p style={{ color: "var(--muted)", fontSize: 15 }}>{product.blurb}</p>

          <div style={{ marginTop: 18 }}>
            <div className="piece-row">
              <span>
                <span className="p-name">{product.name}</span>
                <span className="p-sub">{product.color.name} · Size {product.sizes.includes("M") ? "M" : product.sizes[0]}</span>
              </span>
              <span style={{ fontWeight: 800 }}>{inr(product.price)}</span>
            </div>
            {PAIRINGS.map((piece, i) => (
              <div className="piece-row" key={piece.name}>
                <span>
                  <span className="p-name">{piece.name}</span>
                  <span className="p-sub">{piece.sub}</span>
                </span>
                <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ fontWeight: 800, opacity: included[i] ? 1 : 0.45 }}>{inr(piece.price)}</span>
                  <button
                    className={`piece-toggle${included[i] ? " on" : ""}`}
                    onClick={() => toggle(i)}
                    aria-pressed={included[i]}
                    aria-label={`${included[i] ? "Remove" : "Add"} ${piece.name} from this look`}
                  >
                    {included[i] ? <Minus size={15} /> : <Plus size={15} />}
                  </button>
                </span>
              </div>
            ))}
          </div>

          <div className="look-total">
            <span>Full look</span>
            <strong>{inr(total)}</strong>
          </div>
          <button className="btn btn-primary btn-block" onClick={addFullLook} style={{ marginTop: 12 }}>
            <ShoppingBag size={16} /> Add full look to bag
          </button>
          <p style={{ display: "flex", gap: 7, alignItems: "center", fontSize: 12.5, color: "var(--muted)", marginTop: 14 }}>
            <Check size={14} style={{ color: "#3f7a4e" }} />
            Demo: the kurti goes to your cart — pairings shown for styling.
          </p>
        </Reveal>
      </div>
    </section>
  );
}
