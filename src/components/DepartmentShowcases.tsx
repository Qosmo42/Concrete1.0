"use client";

import React from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight, ArrowUpRight, MessageCircle } from "lucide-react";
import { PRODUCTS, Product, formatPrice } from "@/data/site";
import { buildProductWhatsAppUrl } from "@/lib/whatsapp";
import { Reveal } from "./MotionPrimitives";

function SpotlightRow({ product }: { product: Product }) {
  return (
    <div className="group flex flex-col gap-5 border border-[var(--border-hairline)] bg-white p-5 transition-all duration-300 hover:border-[var(--ink-navy)]/30 hover:shadow-[0_14px_30px_-24px_rgba(8,21,41,0.22)] sm:flex-row sm:items-center">
      <Link
        href={`/products/${product.slug}`}
        className="relative aspect-[4/3] w-full shrink-0 overflow-hidden border border-[var(--border-hairline)]/80 bg-[var(--bg-ice)] sm:h-28 sm:w-36 sm:aspect-auto"
      >
        <Image
          src={product.image}
          alt={product.name}
          fill
          sizes="(max-width: 640px) 100vw, 144px"
          className="object-cover transition-transform duration-700 ease-out group-hover:scale-105"
        />
      </Link>

      <div className="flex flex-1 flex-col justify-between min-w-0">
        <div>
          <p className="text-[11px] tracking-[0.14em] text-[var(--ink-muted)] uppercase">
            {product.brand} · {product.sku}
          </p>
          <Link href={`/products/${product.slug}`}>
            <h4 className="mt-1 truncate font-display text-xl font-medium text-[var(--ink-navy)] transition-colors group-hover:text-[var(--accent-cobalt)]">
              {product.name}
            </h4>
          </Link>
          <p className="mt-1 truncate text-sm text-[var(--ink-slate)]">
            {product.specLine}
          </p>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <span className="text-base font-semibold text-[var(--ink-navy)] tabular-nums">
            {formatPrice(product.price)}
          </span>
          <div className="flex items-center gap-2">
            <a
              href={buildProductWhatsAppUrl(product, 1)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink-navy)] px-4 py-1.5 text-xs text-white transition-colors hover:bg-[var(--accent-cobalt)]"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              <span>WhatsApp</span>
            </a>
            <Link
              href={`/products/${product.slug}`}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-hairline)] text-[var(--ink-navy)] transition-colors hover:border-[var(--ink-navy)]"
              aria-label={`Inspect ${product.name}`}
            >
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export function DepartmentShowcases() {
  const computingPair = PRODUCTS.filter((p) => p.category === "laptops").slice(0, 2);
  const printingPair = PRODUCTS.filter((p) => p.category === "printers").slice(0, 2);

  return (
    <section className="bg-[var(--bg-canvas)] py-24 lg:py-32">
      <div className="mx-auto max-w-[1320px] space-y-24 px-6 lg:space-y-32 lg:px-12">
        {/* Split Showcase 1 — Computing & Workstations */}
        <Reveal>
          <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="relative overflow-hidden border border-[var(--border-hairline)] bg-[var(--bg-midnight)] lg:col-span-6">
              <div className="relative min-h-[380px] h-full w-full">
                <Image
                  src="/images/showcase-computing.jpg"
                  alt="Computing and Workstations"
                  fill
                  sizes="(max-width: 1024px) 100vw, 50vw"
                  className="object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#040B16]/90 via-[#040B16]/35 to-transparent" />

                <div className="absolute inset-x-0 bottom-0 p-8 sm:p-10">
                  <div className="flex flex-wrap gap-2">
                    {["HP", "Lenovo", "Dell", "Apple"].map((brand) => (
                      <span
                        key={brand}
                        className="border border-white/25 bg-[#040B16]/45 px-3 py-1 text-[11px] tracking-[0.14em] text-white/90 uppercase backdrop-blur-sm"
                      >
                        {brand}
                      </span>
                    ))}
                  </div>
                  <h3 className="mt-4 font-display text-3xl font-medium text-white sm:text-4xl">
                    Computing & Workstations
                  </h3>
                  <p className="mt-2 max-w-md text-sm text-[#C7D7EA]">
                    Ultrabooks and enterprise fleets configured for modern offices.
                  </p>
                  <Link
                    href="/shop?category=laptops"
                    className="group mt-6 inline-flex items-center gap-2 rounded-full bg-white px-6 py-2.5 text-xs font-medium tracking-[0.08em] text-[var(--ink-navy)] uppercase transition-colors hover:bg-[var(--accent-glacier)]"
                  >
                    <span>Explore Computing</span>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
                  </Link>
                </div>
              </div>
            </div>

            <div className="flex flex-col justify-between gap-6 lg:col-span-6">
              <div>
                <p className="text-xs tracking-[0.18em] text-[var(--accent-cobalt)] uppercase">
                  Department Spotlight · 01
                </p>
                <h3 className="mt-3 font-display text-3xl font-medium text-[var(--ink-navy)]">
                  Executive Laptops
                </h3>
              </div>
              <div className="flex flex-col gap-5">
                {computingPair.map((item) => (
                  <SpotlightRow key={item.id} product={item} />
                ))}
              </div>
            </div>
          </div>
        </Reveal>

        {/* Split Showcase 2 — Printing & Office Infrastructure (Reversed) */}
        <Reveal>
          <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="order-2 flex flex-col justify-between gap-6 lg:order-1 lg:col-span-6">
              <div>
                <p className="text-xs tracking-[0.18em] text-[var(--accent-cobalt)] uppercase">
                  Department Spotlight · 02
                </p>
                <h3 className="mt-3 font-display text-3xl font-medium text-[var(--ink-navy)]">
                  Office Printing & Imaging
                </h3>
              </div>
              <div className="flex flex-col gap-5">
                {printingPair.map((item) => (
                  <SpotlightRow key={item.id} product={item} />
                ))}
              </div>
            </div>

            <div className="order-1 relative overflow-hidden border border-[var(--border-hairline)] bg-[var(--bg-midnight)] lg:order-2 lg:col-span-6">
              <div className="relative min-h-[380px] h-full w-full">
                <Image
                  src="/images/showcase-printing.jpg"
                  alt="Printing and Office Systems"
                  fill
                  sizes="(max-width: 1024px) 100vw, 50vw"
                  className="object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#040B16]/90 via-[#040B16]/35 to-transparent" />

                <div className="absolute inset-x-0 bottom-0 p-8 sm:p-10">
                  <div className="flex flex-wrap gap-2">
                    {["HP", "Canon", "Epson"].map((brand) => (
                      <span
                        key={brand}
                        className="border border-white/25 bg-[#040B16]/45 px-3 py-1 text-[11px] tracking-[0.14em] text-white/90 uppercase backdrop-blur-sm"
                      >
                        {brand}
                      </span>
                    ))}
                  </div>
                  <h3 className="mt-4 font-display text-3xl font-medium text-white sm:text-4xl">
                    Printing & Office Fleets
                  </h3>
                  <p className="mt-2 max-w-md text-sm text-[#C7D7EA]">
                    Duplex laser MFPs, EcoTank systems, and original consumables.
                  </p>
                  <Link
                    href="/shop?category=printers"
                    className="group mt-6 inline-flex items-center gap-2 rounded-full bg-white px-6 py-2.5 text-xs font-medium tracking-[0.08em] text-[var(--ink-navy)] uppercase transition-colors hover:bg-[var(--accent-glacier)]"
                  >
                    <span>Explore Printers</span>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
