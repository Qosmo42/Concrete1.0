"use client";

import React from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowUpRight, MessageCircle } from "lucide-react";
import { Product, formatPrice } from "@/data/site";
import { buildProductWhatsAppUrl } from "@/lib/whatsapp";

interface ProductCardProps {
  product: Product;
}

export function ProductCard({ product }: ProductCardProps) {
  return (
    <article className="group flex h-full flex-col border border-[var(--border-hairline)] bg-white transition-all duration-500 hover:border-[var(--ink-navy)]/30 hover:shadow-[0_18px_40px_-24px_rgba(8,21,41,0.18)]">
      {/* Studio Image Stage */}
      <Link
        href={`/products/${product.slug}`}
        className="relative block aspect-[4/3] w-full overflow-hidden border-b border-[var(--border-hairline)]/80 bg-[var(--bg-ice)]"
      >
        <Image
          src={product.image}
          alt={product.name}
          fill
          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
          className="object-cover transition-transform duration-700 ease-out group-hover:scale-105"
        />

        {product.badge && (
          <span className="absolute left-4 top-4 border border-[var(--border-hairline)] bg-white/95 px-2.5 py-1 text-[11px] tracking-[0.12em] text-[var(--ink-navy)] uppercase backdrop-blur-sm">
            {product.badge}
          </span>
        )}
      </Link>

      {/* Clean Editorial Card Body */}
      <div className="flex flex-1 flex-col p-6">
        <div className="flex items-center justify-between gap-2 text-[11px] tracking-[0.14em] text-[var(--ink-muted)] uppercase">
          <span>{product.brand}</span>
          <span className="tabular-nums">{product.sku}</span>
        </div>

        <Link href={`/products/${product.slug}`} className="mt-2 block">
          <h3 className="font-display text-xl font-medium leading-snug text-[var(--ink-navy)] transition-colors group-hover:text-[var(--accent-cobalt)]">
            {product.name}
          </h3>
        </Link>

        <p className="mt-2 line-clamp-1 text-sm text-[var(--ink-slate)]">
          {product.specLine}
        </p>

        {/* Bottom Price + Direct WhatsApp Inquiry */}
        <div className="mt-auto pt-6">
          <div className="flex items-baseline gap-2.5 border-t border-[var(--border-hairline)]/80 pt-4">
            <span className="text-lg font-semibold text-[var(--ink-navy)] tabular-nums">
              {formatPrice(product.price)}
            </span>
            {product.comparePrice && (
              <span className="text-xs text-[var(--ink-muted)] line-through tabular-nums">
                {formatPrice(product.comparePrice)}
              </span>
            )}
          </div>

          <div className="mt-4 flex items-center gap-2.5">
            <a
              href={buildProductWhatsAppUrl(product, 1)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[var(--ink-navy)] px-4 py-2.5 text-xs tracking-[0.04em] text-white transition-all duration-300 hover:bg-[var(--accent-cobalt)]"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              <span>Inquire on WhatsApp</span>
            </a>

            <Link
              href={`/products/${product.slug}`}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border-hairline)] text-[var(--ink-navy)] transition-colors hover:border-[var(--ink-navy)] hover:bg-[var(--bg-ice)]"
              aria-label={`View ${product.name} details`}
            >
              <ArrowUpRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}
