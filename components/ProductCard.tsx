"use client";

import { useState } from "react";
import Link from "next/link";
import { Heart, ShoppingBag } from "lucide-react";
import type { Product } from "@/data/products";
import { useCart } from "@/lib/store";
import { inr } from "@/lib/whatsapp";

const badgeClass = (badge?: string) =>
  badge === "New" ? "new" : badge === "Bestseller" ? "bestseller" : "";

export default function ProductCard({ product }: { product: Product }) {
  const add = useCart((s) => s.add);
  const [wished, setWished] = useState(false);
  const off = product.mrp
    ? Math.round(((product.mrp - product.price) / product.mrp) * 100)
    : 0;

  const quickAdd = () => {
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

  return (
    <article className="product-card">
      <div className="product-media">
        {product.badge && (
          <span className={`badge ${badgeClass(product.badge)}`}>{product.badge}</span>
        )}
        <button
          className={`wish-btn${wished ? " active" : ""}`}
          onClick={() => setWished((v) => !v)}
          aria-label={wished ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
          aria-pressed={wished}
        >
          <Heart size={17} />
        </button>
        <Link href={`/shop/${product.slug}/`} aria-label={product.name}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={product.image} alt={`${product.name} in ${product.color.name}`} loading="lazy" decoding="async" />
        </Link>
        <button className="btn btn-primary btn-sm quick-add" onClick={quickAdd}>
          <ShoppingBag size={15} /> Quick add · {product.sizes.includes("M") ? "M" : product.sizes[0]}
        </button>
      </div>
      <div className="product-body">
        <div className="product-meta">
          <span>{product.category}</span>
          <span className="color-dot" style={{ background: product.color.hex }} aria-hidden="true" />
        </div>
        <h3 className="product-name">
          <Link href={`/shop/${product.slug}/`}>{product.name}</Link>
        </h3>
        <p className="product-blurb">{product.blurb}</p>
        <div className="price-row">
          <span className="price">{inr(product.price)}</span>
          {product.mrp && <span className="price mrp">{inr(product.mrp)}</span>}
          {off > 0 && <span className="off">{off}% off</span>}
        </div>
      </div>
    </article>
  );
}
