"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { CategoryId, PRODUCTS } from "@/data/site";
import { ProductCard } from "./ProductCard";
import { EDITORIAL_EASE, Reveal } from "./MotionPrimitives";

const TABS: { id: "all" | CategoryId; label: string }[] = [
  { id: "all", label: "All Featured" },
  { id: "laptops", label: "Laptops" },
  { id: "printers", label: "Printers" },
  { id: "monitors", label: "Displays" },
  { id: "networking", label: "Networking" },
  { id: "security", label: "Security" },
];

export function FeaturedSection() {
  const [activeTab, setActiveTab] = useState<"all" | CategoryId>("all");

  const visibleProducts = useMemo(() => {
    if (activeTab === "all") return PRODUCTS.slice(0, 8);
    return PRODUCTS.filter((p) => p.category === activeTab).slice(0, 8);
  }, [activeTab]);

  return (
    <section
      id="catalog"
      className="border-y border-[var(--border-hairline)] bg-[var(--bg-ice)]/55 py-24 lg:py-32"
    >
      <div className="mx-auto max-w-[1320px] px-6 lg:px-12">
        <Reveal>
          <div className="flex flex-col justify-between gap-8 lg:flex-row lg:items-end">
            <div>
              <p className="text-xs tracking-[0.18em] text-[var(--accent-cobalt)] uppercase">
                Curated Inventory
              </p>
              <h2 className="mt-3 font-display text-3xl font-medium tracking-[-0.015em] text-[var(--ink-navy)] sm:text-4xl">
                Selected Hardware
              </h2>
            </div>

            {/* Minimal Architectural Tab Bar */}
            <div
              className="flex flex-wrap items-center gap-1 border-b border-[var(--border-hairline)] pb-1"
              role="tablist"
              aria-label="Filter featured hardware"
            >
              {TABS.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveTab(tab.id)}
                    className={`relative px-4 py-2 text-sm transition-colors ${
                      isActive
                        ? "font-medium text-[var(--ink-navy)]"
                        : "text-[var(--ink-muted)] hover:text-[var(--ink-navy)]"
                    }`}
                  >
                    {tab.label}
                    {isActive && (
                      <motion.span
                        layoutId="featured-tab-underline"
                        transition={{ duration: 0.35, ease: EDITORIAL_EASE }}
                        className="absolute inset-x-3 -bottom-[5px] h-[2px] bg-[var(--accent-cobalt)]"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </Reveal>

        {/* Airy 4-Column Hardware Grid */}
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: EDITORIAL_EASE }}
          className="mt-12 grid grid-cols-1 gap-7 sm:grid-cols-2 lg:grid-cols-4"
        >
          {visibleProducts.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </motion.div>

        <Reveal delay={0.1}>
          <div className="mt-14 flex justify-center">
            <Link
              href={activeTab === "all" ? "/shop" : `/shop?category=${activeTab}`}
              className="group inline-flex items-center gap-2.5 rounded-full border border-[var(--ink-navy)] bg-white px-8 py-3.5 text-sm tracking-[0.04em] text-[var(--ink-navy)] transition-all duration-300 hover:bg-[var(--ink-navy)] hover:text-white"
            >
              <span>Explore Full Shop</span>
              <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
            </Link>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
