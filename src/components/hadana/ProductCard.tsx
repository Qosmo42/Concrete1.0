"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { fmt, type HProduct } from "@/lib/hadana";
import { useCart } from "./cart";
import { CartIcon } from "./icons";

export const FULL = "bottle";

export function useAdd(p: HProduct) {
  const { add } = useCart();
  const [size, setSize] = useState<string | null>(null); // null = full bottle / single item
  const [done, setDone] = useState(false);
  const price = size ? (p.variants.find((v) => v.size === size)?.price ?? p.price) : p.price;
  const onAdd = () => {
    add(p.id, size ?? FULL);
    setDone(true);
    setTimeout(() => setDone(false), 1400);
  };
  return { size, setSize, price, onAdd, done };
}

export default function ProductCard({ p, priority }: { p: HProduct; priority?: boolean }) {
  const { size, setSize, price, onAdd, done } = useAdd(p);
  const isScent = p.category === "fragrance";
  return (
    <article className="hd-card">
      <Link href={`/hadana/product/${p.slug}`} className="block">
        <div className="pic">
          <Image src={p.images[0]} alt={p.name} width={320} height={320} sizes="(max-width:720px) 45vw, 260px" priority={priority} />
        </div>
        <p className="brand">{p.brand}</p>
        <h3 className="name">{p.name}</h3>
      </Link>
      {isScent && p.variants.length > 0 ? (
        <div className="hd-chips" role="group" aria-label="Decant size">
          {p.variants.map((v) => (
            <button key={v.size} type="button" className="hd-chip" aria-pressed={size === v.size} onClick={() => setSize(size === v.size ? null : v.size)}>
              {v.size}
            </button>
          ))}
        </div>
      ) : (
        <div className="hd-chips" style={{ height: isScent ? 26 : 0 }} />
      )}
      <p className="hd-price">{fmt(price)} MAD{isScent && <small>{size ?? FULL}</small>}</p>
      <button type="button" className="hd-btn block" data-done={done} onClick={onAdd}>
        <CartIcon size={14} /> {done ? "Added" : "Add to cart"}
      </button>
    </article>
  );
}
