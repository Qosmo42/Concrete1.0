"use client";

import { useState } from "react";
import { Play, ShoppingBag, X } from "lucide-react";
import { getProduct, type Product } from "@/data/products";
import { useCart } from "@/lib/store";
import { inr } from "@/lib/whatsapp";
import { asset } from "@/lib/base";
import Reveal from "./Reveal";

const REEL_SLUGS = [
  "meera-straight-cotton-kurti",
  "devika-chanderi-kurti",
  "anokhi-chikankari-kurti",
  "radha-bandhani-kurti",
];

const REEL_TITLES: Record<string, string> = {
  "meera-straight-cotton-kurti": "Rust Maroon Chikankari",
  "devika-chanderi-kurti": "Lavender Chikankari",
  "anokhi-chikankari-kurti": "Ivory Chikankari",
  "radha-bandhani-kurti": "Deep Maroon Scallop",
};

export default function MuseReels() {
  const add = useCart((s) => s.add);
  const [open, setOpen] = useState<Product | null>(null);

  const reels = REEL_SLUGS.map(getProduct).filter(Boolean) as Product[];

  const addToBag = (p: Product) =>
    add({
      slug: p.slug,
      name: p.name,
      price: p.price,
      size: p.sizes.includes("M") ? "M" : p.sizes[0],
      qty: 1,
      image: p.image,
      color: p.color.name,
    });

  return (
    <section className="container" style={{ paddingBottom: "clamp(64px,9vw,120px)" }} aria-labelledby="reels-heading">
      <Reveal className="section-head">
        <div>
          <span className="eyebrow">The muse reels</span>
          <h2 id="reels-heading">Cotton, in motion.</h2>
        </div>
        <p>Lamp rooms, temple lanes, a morning by the sea — tap a reel to watch it full-screen, with sound of the loom.</p>
      </Reveal>

      <div className="snap-row" style={{ justifyContent: "flex-start" }}>
        {reels.map((p) => (
          <button
            key={p.slug}
            className="reel-card"
            onClick={() => setOpen(p)}
            aria-label={`Watch reel: ${REEL_TITLES[p.slug] ?? p.name}`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.image} alt={`${REEL_TITLES[p.slug] ?? p.name} look`} loading="lazy" decoding="async" />
            <span className="reel-grad" aria-hidden="true" />
            <span
              style={{
                position: "absolute", top: 16, right: 16, zIndex: 2, width: 40, height: 40, borderRadius: "50%",
                background: "rgba(252,248,241,.92)", color: "var(--maroon-deep)", display: "grid", placeItems: "center",
              }}
            >
              <Play size={16} />
            </span>
            <span className="reel-body">
              <span style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: ".18em", textTransform: "uppercase", color: "var(--gold-soft)" }}>
                {p.fabric.split("·")[0]}
              </span>
              <h3>{REEL_TITLES[p.slug] ?? p.name}</h3>
            </span>
          </button>
        ))}
      </div>

      {open && (
        <div className="modal-backdrop" onClick={() => setOpen(null)}>
          <div className="modal" role="dialog" aria-modal="true" aria-label={`Reel: ${open.name}`} onClick={(e) => e.stopPropagation()} style={{ maxWidth: 420 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start" }}>
              <div>
                <span className="eyebrow">Muse Reel</span>
                <h3 style={{ marginTop: 8 }}>{REEL_TITLES[open.slug] ?? open.name}</h3>
              </div>
              <button className="icon-btn" onClick={() => setOpen(null)} aria-label="Close reel">
                <X size={18} />
              </button>
            </div>
            <video className="reel-modal-video" src={asset("/videos/muse-reel.mp4")} poster={open.image} preload="none" autoPlay muted loop playsInline style={{ marginTop: 16 }} />
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 16, gap: 12, flexWrap: "wrap" }}>
              <div>
                <strong style={{ fontSize: 17 }}>{open.name}</strong>
                <p style={{ fontSize: 13.5, color: "var(--muted)", margin: 0 }}>
                  {open.color.name} · {inr(open.price)}
                </p>
              </div>
              <button className="btn btn-primary btn-sm" onClick={() => { addToBag(open); setOpen(null); }}>
                <ShoppingBag size={15} /> Add to bag
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
