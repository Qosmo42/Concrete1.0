"use client";

import { Plus } from "lucide-react";
import { products } from "@/data/products";
import { useCart } from "@/lib/store";
import { inr } from "@/lib/whatsapp";
import Reveal from "./Reveal";

const PALETTE: { bg: string; dark: boolean }[] = [
  { bg: "#E9B44C", dark: true },
  { bg: "#3E9B4F", dark: false },
  { bg: "#E4572E", dark: false },
  { bg: "#2F6F6A", dark: false },
  { bg: "#F08A24", dark: true },
  { bg: "#8E44AD", dark: false },
  { bg: "#C81E3A", dark: false },
  { bg: "#1E2A4A", dark: false },
  { bg: "#E63950", dark: false },
  { bg: "#B88A3B", dark: false },
  { bg: "#2A5FA3", dark: false },
  { bg: "#7B1E2B", dark: false },
];

export default function PickKurti() {
  const add = useCart((s) => s.add);

  return (
    <section className="container" style={{ paddingBottom: "clamp(64px,9vw,120px)" }} aria-labelledby="pick-heading">
      <Reveal className="section-head">
        <div>
          <span className="eyebrow">Swipe the row</span>
          <h2 id="pick-heading">Pick a Kurti</h2>
        </div>
        <p>{products.length} silhouettes & colours. Tap a kurti, drop it into your bag.</p>
      </Reveal>

      <div className="snap-row" style={{ paddingTop: 18 }}>
        {products.map((p, i) => {
          const c = PALETTE[i % PALETTE.length];
          const fg = c.dark ? "#231B18" : "#FCF8F1";
          return (
            <article
              key={p.slug}
              className="pick-card"
              style={{
                background: `linear-gradient(160deg, ${c.bg}, ${c.bg}dd)`,
                color: fg,
                transform: `rotate(${i % 2 === 0 ? -3 : 2.5}deg)`,
              }}
            >
              <h3 style={{ color: fg }}>{p.name.split(" ")[0]}</h3>
              <p style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: ".14em", textTransform: "uppercase", opacity: 0.85 }}>
                {p.color.name}
              </p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.image} alt={`${p.name} in ${p.color.name}`} loading="lazy" decoding="async" />
              <div className="pick-foot">
                <span style={{ fontWeight: 800, fontSize: 16 }}>{inr(p.price)}</span>
                <button
                  className="pick-add"
                  aria-label={`Add ${p.name} to cart`}
                  onClick={() =>
                    add({
                      slug: p.slug,
                      name: p.name,
                      price: p.price,
                      size: p.sizes.includes("M") ? "M" : p.sizes[0],
                      qty: 1,
                      image: p.image,
                      color: p.color.name,
                    })
                  }
                >
                  <Plus size={19} />
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
