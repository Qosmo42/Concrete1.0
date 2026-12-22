"use client";

import React, { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  Check,
  Copy,
  MessageCircle,
  Minus,
  Phone,
  Plus,
  ShieldCheck,
  Truck,
  FileText,
} from "lucide-react";
import { Product, SITE_CONFIG, formatPrice } from "@/data/site";
import { buildProductWhatsAppUrl } from "@/lib/whatsapp";
import { ProductCard } from "./ProductCard";
import { EDITORIAL_EASE } from "./MotionPrimitives";

interface ProductDetailClientProps {
  product: Product;
  related: Product[];
}

export function ProductDetailClient({ product, related }: ProductDetailClientProps) {
  const [activeImage, setActiveImage] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState("");
  const [copied, setCopied] = useState(false);

  const gallery = product.gallery.length > 0 ? product.gallery : [product.image];

  const whatsappUrl = (() => {
    const base = buildProductWhatsAppUrl(product, quantity);
    if (!note.trim()) return base;
    return `${base}${encodeURIComponent(`\n• Note: ${note.trim()}`)}`;
  })();

  const handleCopySummary = async () => {
    const text = `${product.name} (${product.sku}) — ${formatPrice(product.price)} | ${product.specLine}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard not permitted
    }
  };

  return (
    <main className="min-h-screen bg-[var(--bg-canvas)]">
      {/* Subtle Breadcrumb Bar */}
      <div className="border-b border-[var(--border-hairline)] bg-[var(--bg-ice)]/60">
        <div className="mx-auto flex max-w-[1320px] items-center justify-between gap-4 px-6 py-4 text-xs lg:px-12">
          <nav
            className="flex flex-wrap items-center gap-2 tracking-[0.1em] text-[var(--ink-muted)] uppercase"
            aria-label="Breadcrumb"
          >
            <Link href="/" className="transition-colors hover:text-[var(--ink-navy)]">
              Home
            </Link>
            <span>/</span>
            <Link href="/shop" className="transition-colors hover:text-[var(--ink-navy)]">
              Shop
            </Link>
            <span>/</span>
            <Link
              href={`/shop?category=${product.category}`}
              className="transition-colors hover:text-[var(--ink-navy)]"
            >
              {product.categoryLabel}
            </Link>
            <span>/</span>
            <span className="text-[var(--ink-navy)]">{product.name}</span>
          </nav>

          <Link
            href="/shop"
            className="hidden items-center gap-1.5 text-xs tracking-[0.08em] text-[var(--ink-slate)] uppercase transition-colors hover:text-[var(--accent-cobalt)] sm:inline-flex"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Shop</span>
          </Link>
        </div>
      </div>

      {/* Main Editorial Product Split */}
      <section className="py-12 lg:py-20">
        <div className="mx-auto max-w-[1320px] px-6 lg:px-12">
          <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 lg:gap-16">
            {/* Left Gallery Column */}
            <div className="lg:col-span-6">
              <div className="relative aspect-[4/3] w-full overflow-hidden border border-[var(--border-hairline)] bg-[var(--bg-ice)]">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={gallery[activeImage]}
                    initial={{ opacity: 0, scale: 1.025 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.45, ease: EDITORIAL_EASE }}
                    className="absolute inset-0"
                  >
                    <Image
                      src={gallery[activeImage]}
                      alt={product.name}
                      fill
                      priority
                      sizes="(max-width: 1024px) 100vw, 50vw"
                      className="object-cover"
                    />
                  </motion.div>
                </AnimatePresence>

                {product.badge && (
                  <span className="absolute left-5 top-5 border border-[var(--border-hairline)] bg-white/95 px-3 py-1 text-[11px] tracking-[0.14em] text-[var(--ink-navy)] uppercase backdrop-blur-sm">
                    {product.badge}
                  </span>
                )}
              </div>

              {/* Clean Thumbnails */}
              {gallery.length > 1 && (
                <div className="mt-4 grid grid-cols-4 gap-3">
                  {gallery.map((src, idx) => (
                    <button
                      key={`${src}-${idx}`}
                      type="button"
                      onClick={() => setActiveImage(idx)}
                      className={`relative aspect-[4/3] overflow-hidden border transition-all ${
                        activeImage === idx
                          ? "border-[var(--accent-cobalt)] ring-1 ring-[var(--accent-cobalt)]"
                          : "border-[var(--border-hairline)] opacity-70 hover:opacity-100"
                      }`}
                      aria-label={`View image ${idx + 1}`}
                    >
                      <Image
                        src={src}
                        alt={`${product.name} view ${idx + 1}`}
                        fill
                        sizes="150px"
                        className="object-cover"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Right Information & Direct WhatsApp Inquiry Column */}
            <div className="flex flex-col lg:col-span-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs tracking-[0.16em] text-[var(--accent-cobalt)] uppercase">
                  {product.brand} · {product.sku}
                </span>

                <span className="inline-flex items-center gap-2 text-xs text-[var(--ink-slate)]">
                  <span className="h-2 w-2 rounded-full bg-[var(--accent-cobalt)]" />
                  {product.inStock ? "In Stock · Accra Showroom" : "Available on Order"}
                </span>
              </div>

              <h1 className="mt-4 font-display text-3xl font-medium leading-[1.1] tracking-[-0.015em] text-[var(--ink-navy)] sm:text-5xl">
                {product.name}
              </h1>

              <div className="mt-5 flex items-baseline gap-3">
                <span className="text-2xl font-semibold text-[var(--ink-navy)] sm:text-3xl tabular-nums">
                  {formatPrice(product.price)}
                </span>
                {product.comparePrice && (
                  <span className="text-base text-[var(--ink-muted)] line-through tabular-nums">
                    {formatPrice(product.comparePrice)}
                  </span>
                )}
              </div>

              <p className="mt-5 text-base leading-relaxed text-[var(--ink-slate)]">
                {product.summary}
              </p>

              {/* Key Highlights */}
              <ul className="mt-7 space-y-2.5 border-y border-[var(--border-hairline)] py-6">
                {product.highlights.map((item) => (
                  <li
                    key={item}
                    className="flex items-start gap-3 text-sm text-[var(--ink-navy)]"
                  >
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-cobalt)]" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>

              {/* Direct Inquiry Configurator (Quantity + Optional Note) */}
              <div className="mt-7 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-xs tracking-[0.14em] text-[var(--ink-muted)] uppercase">
                      Quantity
                    </p>
                    <div className="mt-2 inline-flex items-center border border-[var(--border-hairline)] bg-white">
                      <button
                        type="button"
                        onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                        className="flex h-10 w-10 items-center justify-center text-[var(--ink-navy)] transition-colors hover:bg-[var(--bg-ice)]"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="h-4 w-4" />
                      </button>
                      <span className="w-12 text-center text-sm font-medium text-[var(--ink-navy)] tabular-nums">
                        {quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => setQuantity((q) => q + 1)}
                        className="flex h-10 w-10 items-center justify-center text-[var(--ink-navy)] transition-colors hover:bg-[var(--bg-ice)]"
                        aria-label="Increase quantity"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {quantity > 1 && (
                    <div className="text-right">
                      <p className="text-xs tracking-[0.14em] text-[var(--ink-muted)] uppercase">
                        Estimated Total
                      </p>
                      <p className="mt-2 text-lg font-semibold text-[var(--ink-navy)] tabular-nums">
                        {formatPrice(product.price * quantity)}
                      </p>
                    </div>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="product-inquiry-note"
                    className="block text-xs tracking-[0.14em] text-[var(--ink-muted)] uppercase"
                  >
                    Optional Note (Delivery Area or Corporate Request)
                  </label>
                  <input
                    id="product-inquiry-note"
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="e.g., Need pro-forma invoice & delivery to Airport Residential"
                    className="mt-2 w-full border border-[var(--border-hairline)] bg-[var(--bg-ice)]/50 px-4 py-3 text-sm text-[var(--ink-navy)] placeholder:text-[var(--ink-muted)]/70 focus:border-[var(--accent-cobalt)] focus:bg-white focus:outline-none"
                  />
                </div>

                {/* Primary WhatsApp CTA */}
                <div className="flex flex-col gap-3 pt-1 sm:flex-row">
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex flex-1 items-center justify-center gap-2.5 rounded-full bg-[var(--ink-navy)] px-8 py-4 text-sm font-medium tracking-[0.03em] text-white transition-all duration-300 hover:bg-[var(--accent-cobalt)]"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>Inquire on WhatsApp</span>
                  </a>

                  <a
                    href={SITE_CONFIG.phoneHref}
                    className="inline-flex items-center justify-center gap-2 rounded-full border border-[var(--border-hairline)] bg-white px-6 py-4 text-sm text-[var(--ink-navy)] transition-colors hover:border-[var(--ink-navy)] hover:bg-[var(--bg-ice)]"
                  >
                    <Phone className="h-4 w-4 text-[var(--accent-cobalt)]" />
                    <span>Call Sales</span>
                  </a>

                  <button
                    type="button"
                    onClick={handleCopySummary}
                    className="inline-flex items-center justify-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-white px-4 py-4 text-xs text-[var(--ink-slate)] transition-colors hover:border-[var(--ink-navy)] hover:text-[var(--ink-navy)]"
                    aria-label="Copy product summary"
                  >
                    {copied ? (
                      <Check className="h-4 w-4 text-[var(--accent-cobalt)]" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                    <span className="sm:hidden">{copied ? "Copied" : "Copy Specs"}</span>
                  </button>
                </div>

                {/* Assurance Row */}
                <div className="grid grid-cols-1 gap-3 border-t border-[var(--border-hairline)] pt-6 text-xs text-[var(--ink-slate)] sm:grid-cols-3">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--accent-cobalt)]" />
                    <span>{product.warranty}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Truck className="h-4 w-4 shrink-0 text-[var(--accent-cobalt)]" />
                    <span>Accra & Nationwide Dispatch</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 shrink-0 text-[var(--accent-cobalt)]" />
                    <span>VAT / Pro-Forma Ready</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Technical Specifications Table */}
          <div className="mt-20 border-t border-[var(--border-hairline)] pt-16 lg:mt-24">
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
              <div className="lg:col-span-4">
                <p className="text-xs tracking-[0.18em] text-[var(--accent-cobalt)] uppercase">
                  Architecture
                </p>
                <h2 className="mt-3 font-display text-3xl font-medium text-[var(--ink-navy)]">
                  Technical Specifications
                </h2>
                <p className="mt-3 text-sm text-[var(--ink-slate)]">
                  Verified factory specifications for {product.sku}.
                </p>
              </div>

              <div className="lg:col-span-8">
                <dl className="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
                  {product.specs.map((spec) => (
                    <div
                      key={spec.label}
                      className="grid grid-cols-1 gap-2 py-4 sm:grid-cols-3 sm:gap-6"
                    >
                      <dt className="text-xs tracking-[0.12em] text-[var(--ink-muted)] uppercase">
                        {spec.label}
                      </dt>
                      <dd className="text-sm font-medium text-[var(--ink-navy)] sm:col-span-2">
                        {spec.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Related Hardware */}
      {related.length > 0 && (
        <section className="border-t border-[var(--border-hairline)] bg-[var(--bg-ice)]/55 py-20 lg:py-24">
          <div className="mx-auto max-w-[1320px] px-6 lg:px-12">
            <div className="flex items-end justify-between gap-4">
              <div>
                <p className="text-xs tracking-[0.18em] text-[var(--accent-cobalt)] uppercase">
                  Continue Exploring
                </p>
                <h2 className="mt-2 font-display text-3xl font-medium text-[var(--ink-navy)]">
                  Related Hardware
                </h2>
              </div>
              <Link
                href="/shop"
                className="text-sm text-[var(--ink-slate)] transition-colors hover:text-[var(--accent-cobalt)]"
              >
                View all →
              </Link>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-7 sm:grid-cols-2 lg:grid-cols-4">
              {related.map((item) => (
                <ProductCard key={item.id} product={item} />
              ))}
            </div>
          </div>
        </section>
      )}
    </main>
  );
}
