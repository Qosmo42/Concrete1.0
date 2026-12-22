"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Plus } from "lucide-react";
import { categories, products, type Category } from "@/data/products";
import { useCart } from "@/lib/store";
import { inr } from "@/lib/whatsapp";
import Reveal from "./Reveal";

export default function Rail() {
  const add = useCart((s) => s.add);
  const [cat, setCat] = useState<Category | "All">("All");

  const items = useMemo(
    () => products.filter((p) => cat === "All" || p.category === cat),
    [cat]
  );

  const filterLabel = (c: Category | "All") =>
    c === "All" ? "All pieces" : `${c} Kurtis`;

  return (
    <section className="container" style={{ paddingBottom: "clamp(64px,9vw,120px)" }} aria-labelledby="rail-heading">
      <Reveal className="section-head">
        <div>
          <span className="eyebrow">The collection</span>
          <h2 id="rail-heading">Every kurti, on the rail.</h2>
        </div>
        <Link href="/shop/" className="btn btn-outline btn-sm">
          Open the shop <ArrowRight size={15} />
        </Link>
      </Reveal>

      <div className="pills" role="group" aria-label="Filter the rail by category" style={{ marginBottom: 34 }}>
        {categories.map((c) => {
          const count = c === "All" ? products.length : products.filter((p) => p.category === c).length;
          return (
            <button
              key={c}
              className={`pill${cat === c ? " active" : ""}`}
              onClick={() => setCat(c)}
              aria-pressed={cat === c}
            >
              {filterLabel(c)} · {count}
            </button>
          );
        })}
      </div>

      <Reveal>
        <div className="rail-wrap">
          <div className="rail-rod" aria-hidden="true" />
          <div className="rail-items" key={cat}>
            {items.map((p, i) => (
              <article className="rail-item" key={p.slug}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={p.image}
                  alt={`${p.name} hanging on the rail`}
                  loading="lazy"
                  decoding="async"
                  style={{ animationDelay: `${(i % 6) * 0.45}s` }}
                />
                <h4>{p.name}</h4>
                <p className="r-meta">
                  {p.color.name} · {inr(p.price)}
                  {p.mrp && (
                    <span style={{ textDecoration: "line-through", marginLeft: 6 }}>{inr(p.mrp)}</span>
                  )}
                </p>
                <button
                  className="rail-add"
                  aria-label={`Add ${p.name} (size ${p.sizes.includes("M") ? "M" : p.sizes[0]}) to cart`}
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
                  <Plus size={17} />
                </button>
              </article>
            ))}
          </div>
        </div>
      </Reveal>
      <p role="status" style={{ textAlign: "center", fontSize: 13, color: "var(--muted)", marginTop: 26 }}>
        Showing {items.length} of {products.length} kurtis on the rail
        {cat !== "All" ? ` — ${cat}` : ""}
      </p>
    </section>
  );
}
