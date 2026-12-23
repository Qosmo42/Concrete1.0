"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { fmt, shopHref, type HProduct } from "@/lib/hadana";
import { FULL, useAdd } from "./ProductCard";
import { CartIcon } from "./icons";
import { scallop } from "./scallop";

const WA = "212641243693";
const BLOBS = [scallop(100, 100, 92, 6, 14), scallop(100, 100, 92, 8, 10)];

export default function Detail({ p }: { p: HProduct }) {
  const { size, setSize, price, onAdd, done } = useAdd(p);
  const [img, setImg] = useState(0);
  const isScent = p.category === "fragrance";
  const back = p.category === "purse" ? shopHref(["purses"]) : shopHref([p.category === "fragrance" ? "fragrances" : "accessories", p.gender]);
  return (
    <div className="hd-wrap hd-pd">
      {(["l", "r"] as const).map((side) => (
        <div key={side} className={`hd-pd-corner ${side}`} aria-hidden>
          {BLOBS.map((d, i) => <svg key={i} viewBox="0 0 200 200"><path d={d} /></svg>)}
        </div>
      ))}
      <p className="pt-6 text-[12px] text-[#6b665f]"><Link href={back} className="underline">← Back to products</Link></p>
      <div className="hd-detail">
        <div>
          <div className="main"><Image src={p.images[img]} alt={p.name} width={640} height={640} priority /></div>
          {p.images.length > 1 && (
            <div className="hd-thumbs">
              {p.images.map((src, i) => (
                <button key={src} type="button" aria-pressed={i === img} aria-label={`Image ${i + 1}`} onClick={() => setImg(i)}><Image src={src} alt="" width={64} height={64} /></button>
              ))}
            </div>
          )}
        </div>
        <div>
          <p className="hd-kicker">{p.brand}</p>
          <h1 className="serif mt-2 text-[32px] leading-tight">{p.name}</h1>
          <p className="mt-5 text-[26px] font-medium tabular-nums">{fmt(price)} MAD{isScent && <small className="ml-2 text-[12px] text-[#4a5a78]">{size ?? FULL}</small>}</p>
          {isScent && p.variants.length > 0 && (
            <div className="mt-6">
              <p className="text-[12px] font-semibold">Size</p>
              <div className="hd-chips" style={{ marginTop: ".5rem" }}>
                <button type="button" className="hd-chip" style={{ fontSize: 10, padding: ".55rem .8rem" }} aria-pressed={size === null} onClick={() => setSize(null)}>FULL BOTTLE</button>
                {p.variants.map((v) => (
                  <button key={v.size} type="button" className="hd-chip" style={{ fontSize: 10, padding: ".55rem .8rem" }} aria-pressed={size === v.size} onClick={() => setSize(v.size)}>{v.size}</button>
                ))}
              </div>
            </div>
          )}
          <div className="hd-pd-actions">
            <a className="hd-btn big order" target="_blank" rel="noreferrer"
              href={`https://wa.me/${WA}?text=${encodeURIComponent(`Hello Hadana Store, I would like to order:\n${p.name} (${isScent ? (size ?? "full bottle") : "1 piece"}) — ${fmt(price)} MAD`)}`}>
              Order now
            </a>
            <button type="button" className="hd-btn" data-done={done} onClick={onAdd}><CartIcon size={16} /> {done ? "Added to cart" : "Add to cart"}</button>
          </div>
          <ul className="mt-8 space-y-1 text-[12px] text-[#555]"><li>Cash on delivery</li><li>Home delivery available from 20 MAD</li><li>Premium quality check before shipping</li></ul>
        </div>
      </div>
    </div>
  );
}
