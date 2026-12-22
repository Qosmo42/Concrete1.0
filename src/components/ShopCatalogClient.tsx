"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { MessageCircle, RotateCcw, Search, SlidersHorizontal } from "lucide-react";
import { CATEGORIES, CategoryId, PARTNER_BRANDS, PRODUCTS } from "@/data/site";
import { buildGeneralWhatsAppUrl } from "@/lib/whatsapp";
import { ProductCard } from "./ProductCard";
import { EDITORIAL_EASE } from "./MotionPrimitives";

type SortOption = "featured" | "price-asc" | "price-desc";

export function ShopCatalogClient() {
  const searchParams = useSearchParams();
  const initialCategory = (searchParams.get("category") as CategoryId | null) || "all";
  const initialBrand = searchParams.get("brand") || "all";

  const [selectedCategory, setSelectedCategory] = useState<"all" | CategoryId>(
    CATEGORIES.some((c) => c.id === initialCategory) ? initialCategory : "all"
  );
  const [selectedBrand, setSelectedBrand] = useState<string>(initialBrand);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortOption>("featured");

  const availableBrands = useMemo(() => {
    const set = new Set(PRODUCTS.map((p) => p.brand));
    return PARTNER_BRANDS.filter((b) => set.has(b));
  }, []);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = PRODUCTS.filter((p) => {
      if (selectedCategory !== "all" && p.category !== selectedCategory) return false;
      if (
        selectedBrand !== "all" &&
        p.brand.toLowerCase() !== selectedBrand.toLowerCase()
      ) {
        return false;
      }
      if (
        q &&
        !(
          p.name.toLowerCase().includes(q) ||
          p.brand.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.specLine.toLowerCase().includes(q) ||
          p.categoryLabel.toLowerCase().includes(q)
        )
      ) {
        return false;
      }
      return true;
    });

    if (sortBy === "price-asc") {
      return [...list].sort((a, b) => a.price - b.price);
    }
    if (sortBy === "price-desc") {
      return [...list].sort((a, b) => b.price - a.price);
    }
    return list;
  }, [selectedCategory, selectedBrand, searchQuery, sortBy]);

  const hasActiveFilters =
    selectedCategory !== "all" || selectedBrand !== "all" || searchQuery.trim() !== "";

  const resetFilters = () => {
    setSelectedCategory("all");
    setSelectedBrand("all");
    setSearchQuery("");
    setSortBy("featured");
  };

  return (
    <main className="min-h-screen bg-[var(--bg-canvas)]">
      {/* Clean Editorial Header Banner */}
      <section className="border-b border-[var(--border-hairline)] bg-[var(--bg-ice)]/70 py-14 lg:py-20">
        <div className="mx-auto max-w-[1320px] px-6 lg:px-12">
          <nav
            className="flex items-center gap-2 text-xs tracking-[0.12em] text-[var(--ink-muted)] uppercase"
            aria-label="Breadcrumb"
          >
            <Link href="/" className="transition-colors hover:text-[var(--ink-navy)]">
              Home
            </Link>
            <span>/</span>
            <span className="text-[var(--ink-navy)]">Shop</span>
          </nav>

          <div className="mt-5 flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div>
              <h1 className="font-display text-4xl font-medium tracking-[-0.02em] text-[var(--ink-navy)] sm:text-5xl">
                Hardware Catalog
              </h1>
              <p className="mt-3 max-w-xl text-base text-[var(--ink-slate)]">
                Select any unit to inspect full specifications or open a direct
                WhatsApp inquiry with our Accra sales desk.
              </p>
            </div>

            <p className="text-sm text-[var(--ink-muted)] tabular-nums">
              Showing <span className="font-medium text-[var(--ink-navy)]">{filteredProducts.length}</span> of{" "}
              {PRODUCTS.length} units
            </p>
          </div>
        </div>
      </section>

      {/* Filter Toolbar & Product Grid */}
      <section className="py-12 lg:py-16">
        <div className="mx-auto max-w-[1320px] px-6 lg:px-12">
          {/* Category Pills */}
          <div className="flex flex-wrap items-center gap-2.5 pb-6 border-b border-[var(--border-hairline)]">
            <button
              type="button"
              onClick={() => setSelectedCategory("all")}
              className={`rounded-full px-4 py-2 text-xs tracking-[0.06em] uppercase transition-all ${
                selectedCategory === "all"
                  ? "bg-[var(--ink-navy)] text-white"
                  : "border border-[var(--border-hairline)] bg-white text-[var(--ink-slate)] hover:border-[var(--ink-navy)] hover:text-[var(--ink-navy)]"
              }`}
            >
              All Departments
            </button>

            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`rounded-full px-4 py-2 text-xs tracking-[0.06em] uppercase transition-all ${
                  selectedCategory === cat.id
                    ? "bg-[var(--ink-navy)] text-white"
                    : "border border-[var(--border-hairline)] bg-white text-[var(--ink-slate)] hover:border-[var(--ink-navy)] hover:text-[var(--ink-navy)]"
                }`}
              >
                {cat.shortLabel}
              </button>
            ))}
          </div>

          {/* Search, Brand & Sort Row */}
          <div className="mt-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by model, SKU, or spec..."
                className="w-full border border-[var(--border-hairline)] bg-white py-2.5 pl-11 pr-4 text-sm text-[var(--ink-navy)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent-cobalt)] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex items-center gap-2 border border-[var(--border-hairline)] bg-white px-3.5 py-2 text-sm text-[var(--ink-slate)]">
                <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                <select
                  aria-label="Filter by brand"
                  value={selectedBrand}
                  onChange={(e) => setSelectedBrand(e.target.value)}
                  className="bg-transparent text-sm text-[var(--ink-navy)] focus:outline-none"
                >
                  <option value="all">All Brands</option>
                  {availableBrands.map((brand) => (
                    <option key={brand} value={brand}>
                      {brand}
                    </option>
                  ))}
                </select>
              </div>

              <div className="inline-flex items-center gap-2 border border-[var(--border-hairline)] bg-white px-3.5 py-2 text-sm text-[var(--ink-slate)]">
                <select
                  aria-label="Sort hardware"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  className="bg-transparent text-sm text-[var(--ink-navy)] focus:outline-none"
                >
                  <option value="featured">Sort: Featured</option>
                  <option value="price-asc">Price: Low to High</option>
                  <option value="price-desc">Price: High to Low</option>
                </select>
              </div>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1.5 text-xs tracking-[0.08em] text-[var(--accent-cobalt)] uppercase hover:text-[var(--ink-navy)]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset</span>
                </button>
              )}
            </div>
          </div>

          {/* Product Grid */}
          {filteredProducts.length === 0 ? (
            <div className="mt-16 border border-[var(--border-hairline)] bg-[var(--bg-ice)]/60 px-6 py-16 text-center">
              <h2 className="font-display text-2xl font-medium text-[var(--ink-navy)]">
                No matching hardware in current view
              </h2>
              <p className="mt-2 text-sm text-[var(--ink-slate)]">
                We source custom configurations directly from authorized distributors.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={resetFilters}
                  className="rounded-full border border-[var(--ink-navy)] bg-white px-6 py-2.5 text-sm text-[var(--ink-navy)] hover:bg-[var(--bg-ice)]"
                >
                  Reset Filters
                </button>
                <a
                  href={buildGeneralWhatsAppUrl(
                    searchQuery ? `Custom Sourcing: ${searchQuery}` : "Custom Hardware Sourcing"
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-full bg-[var(--ink-navy)] px-6 py-2.5 text-sm text-white hover:bg-[var(--accent-cobalt)]"
                >
                  <MessageCircle className="h-4 w-4" />
                  <span>Request via WhatsApp</span>
                </a>
              </div>
            </div>
          ) : (
            <motion.div
              key={`${selectedCategory}-${selectedBrand}-${sortBy}`}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, ease: EDITORIAL_EASE }}
              className="mt-10 grid grid-cols-1 gap-7 sm:grid-cols-2 lg:grid-cols-4"
            >
              {filteredProducts.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </motion.div>
          )}

          {/* Custom Sourcing Architectural Strip */}
          <div className="mt-20 flex flex-col items-start justify-between gap-6 border border-[var(--border-hairline)] bg-[var(--bg-midnight)] p-8 text-white sm:p-10 lg:flex-row lg:items-center">
            <div>
              <p className="text-xs tracking-[0.18em] text-[var(--accent-glacier)] uppercase">
                Bespoke Sourcing
              </p>
              <h2 className="mt-2 font-display text-2xl font-medium sm:text-3xl">
                Need bulk units or a specific SKU?
              </h2>
              <p className="mt-1 text-sm text-[var(--ink-on-dark-muted)]">
                Send your specification sheet directly on WhatsApp for corporate
                pricing and lead times.
              </p>
            </div>

            <a
              href={buildGeneralWhatsAppUrl("Bulk / Custom SKU Sourcing")}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center gap-2 rounded-full bg-white px-7 py-3.5 text-sm font-medium text-[var(--ink-navy)] transition-colors hover:bg-[var(--accent-glacier)]"
            >
              <MessageCircle className="h-4 w-4" />
              <span>Message Sales Desk</span>
            </a>
          </div>
        </div>
      </section>
    </main>
  );
}
