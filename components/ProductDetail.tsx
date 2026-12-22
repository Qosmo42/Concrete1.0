"use client";

import { useState } from "react";
import { MessageCircle, RotateCcw, ShoppingBag, Truck } from "lucide-react";
import type { Product } from "@/data/products";
import { useCart } from "@/lib/store";
import { inr } from "@/lib/whatsapp";
import { site } from "@/data/site";

export default function ProductDetail({ product }: { product: Product }) {
  const add = useCart((s) => s.add);
  const setOpen = useCart((s) => s.setOpen);
  const [size, setSize] = useState<string | null>(null);
  const [qty, setQtyLocal] = useState(1);
  const [error, setError] = useState(false);

  const off = product.mrp
    ? Math.round(((product.mrp - product.price) / product.mrp) * 100)
    : 0;

  const addToCart = (openAfter: boolean) => {
    if (!size) {
      setError(true);
      document
        .querySelector(".size-row")
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setError(false);
    add({
      slug: product.slug,
      name: product.name,
      price: product.price,
      size,
      qty,
      image: product.image,
      color: product.color.name,
    });
    if (openAfter) setOpen(true);
  };

  return (
    <div className="detail-info">
      <div className="product-meta">
        <span>{product.category}</span>
        {product.badge && <span className={`badge ${product.badge === "New" ? "new" : product.badge === "Bestseller" ? "bestseller" : ""}`} style={{ position: "static" }}>{product.badge}</span>}
      </div>
      <h1>{product.name}</h1>
      <div className="price-row">
        <span className="price">{inr(product.price)}</span>
        {product.mrp && <span className="price mrp">{inr(product.mrp)}</span>}
        {off > 0 && <span className="off">{off}% off</span>}
      </div>
      <p style={{ color: "#5d4c42", maxWidth: "58ch" }}>{product.description}</p>

      <div className="size-label">
        <span>Select size</span>
        <span style={{ color: error ? "var(--maroon)" : "var(--muted)", textTransform: "none", letterSpacing: 0 }}>
          {size ? `Size ${size}` : error ? "Please choose a size" : "S – XXL"}
        </span>
      </div>
      <div className="size-row" role="radiogroup" aria-label="Size">
        {product.sizes.map((s) => (
          <button
            key={s}
            role="radio"
            aria-checked={size === s}
            className={`size-btn${size === s ? " selected" : ""}`}
            onClick={() => {
              setSize(s);
              setError(false);
            }}
          >
            {s}
          </button>
        ))}
      </div>

      <div className="size-label" style={{ marginTop: 28 }}>
        <span>Quantity</span>
      </div>
      <div className="qty-row" aria-label="Quantity">
        <button onClick={() => setQtyLocal((q) => Math.max(1, q - 1))} disabled={qty <= 1} aria-label="Decrease quantity">
          −
        </button>
        <output aria-live="polite">{qty}</output>
        <button onClick={() => setQtyLocal((q) => Math.min(10, q + 1))} aria-label="Increase quantity">
          +
        </button>
      </div>

      <div className="detail-actions">
        <button className="btn btn-primary" onClick={() => addToCart(true)}>
          <ShoppingBag size={16} /> Add to cart
        </button>
        <button className="btn btn-gold" onClick={() => addToCart(true)}>
          <MessageCircle size={16} /> Order on WhatsApp
        </button>
      </div>
      <p className="fine-print">
        <Truck size={15} style={{ color: "var(--maroon)" }} />
        {site.policies.shipping}
      </p>
      <p className="fine-print" style={{ marginTop: 4 }}>
        <RotateCcw size={15} style={{ color: "var(--maroon)" }} />
        {site.policies.returns}
      </p>

      <dl className="spec-table">
        <dt>Colour</dt>
        <dd style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span className="color-dot" style={{ background: product.color.hex }} /> {product.color.name}
        </dd>
        <dt>Fabric</dt>
        <dd>{product.fabric}</dd>
        <dt>Print / Work</dt>
        <dd>{product.print}</dd>
        <dt>Sizes</dt>
        <dd>{product.sizes.join(" · ")}</dd>
      </dl>

      <div className="accordions">
        <details open>
          <summary>About this kurti</summary>
          <p>{product.description} {product.blurb}</p>
        </details>
        <details>
          <summary>Fabric & care</summary>
          <p>
            {product.fabric}. {product.care} Slight variations in print and hand embroidery
            are a sign of the hand-made, small-batch process.
          </p>
        </details>
        <details>
          <summary>Shipping, returns & exchange</summary>
          <p>
            {site.policies.shipping} {site.policies.returns} To exchange a size, message
            us on WhatsApp within 7 days of delivery with your order details.
          </p>
        </details>
      </div>
    </div>
  );
}
