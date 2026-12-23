"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Search, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import {
  CATALOG_PAGE_SIZE,
  DEFAULT_FILTERS,
  RATING_OPTIONS,
  SORT_OPTIONS,
  isCatalogSort,
  type CatalogFilters,
} from "@/lib/catalog";
import { cn } from "@/lib/utils";
import type { ProductListResponse } from "@/types/api";
import { ProductCard, ProductCardSkeleton } from "./product-card";
import { CartNoticeToast, useAddToCart } from "./use-add-to-cart";

const DEBOUNCE_MS = 350;

function useDebouncedValue<T>(value: T, delay = DEBOUNCE_MS): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

function parsePrice(value: string): number | null {
  if (value.trim() === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

const pillClass = (active: boolean) =>
  cn(
    "cursor-pointer rounded-md border px-3 py-1.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]",
    active
      ? "border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]"
      : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
  );

export function CatalogView({ initialFilters }: { initialFilters: CatalogFilters }) {
  const router = useRouter();
  const [filters, setFilters] = useState<CatalogFilters>(initialFilters);
  const [data, setData] = useState<ProductListResponse | null>(null);
  const [categories, setCategories] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const { addToCart, pendingId, notice, dismissNotice } = useAddToCart();

  // Free-text fields are debounced; pills/selects apply immediately.
  const search = useDebouncedValue(filters.search);
  const minPriceRaw = useDebouncedValue(filters.minPrice);
  const maxPriceRaw = useDebouncedValue(filters.maxPrice);

  const minPrice = parsePrice(minPriceRaw);
  const maxPrice = parsePrice(maxPriceRaw);
  const priceRangeInvalid =
    minPrice !== null && maxPrice !== null && minPrice > maxPrice;

  const queryString = useMemo(() => {
    const qs = new URLSearchParams();
    if (search.trim()) qs.set("search", search.trim());
    if (filters.category) qs.set("category", filters.category);
    if (!priceRangeInvalid) {
      if (minPrice !== null) qs.set("minPrice", String(minPrice));
      if (maxPrice !== null) qs.set("maxPrice", String(maxPrice));
    }
    if (filters.minRating > 0) qs.set("minRating", String(filters.minRating));
    if (filters.sort !== "newest") qs.set("sort", filters.sort);
    if (filters.page > 1) qs.set("page", String(filters.page));
    return qs.toString();
  }, [
    search,
    filters.category,
    filters.minRating,
    filters.sort,
    filters.page,
    minPrice,
    maxPrice,
    priceRangeInvalid,
  ]);

  // Keep the URL shareable and back-button friendly without re-rendering the server page.
  useEffect(() => {
    router.replace(queryString ? `/products?${queryString}` : "/products", {
      scroll: false,
    });
  }, [queryString, router]);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setError(null);

    const apiQuery = new URLSearchParams(queryString);
    apiQuery.set("limit", String(CATALOG_PAGE_SIZE));

    api
      .get<ProductListResponse>(`/products?${apiQuery.toString()}`, {
        signal: controller.signal,
        skipAuth: true,
      })
      .then((res) => {
        setData(res);
        setCategories(res.categories);
        setIsLoading(false);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Could not load products.");
        setIsLoading(false);
      });

    return () => controller.abort();
  }, [queryString, reloadKey]);

  const update = (patch: Partial<CatalogFilters>) =>
    setFilters((prev) => ({ ...prev, page: 1, ...patch }));

  const resetFilters = () => setFilters(DEFAULT_FILTERS);

  const activeFilterCount =
    (filters.category ? 1 : 0) +
    (filters.minPrice ? 1 : 0) +
    (filters.maxPrice ? 1 : 0) +
    (filters.minRating > 0 ? 1 : 0);

  const items = data?.items ?? [];
  const totalPages = data?.totalPages ?? 1;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-hairline)] pb-6">
        <div className="space-y-1">
          <h1 className="text-3xl font-bold tracking-tight text-[var(--ink-primary)]">
            Catalog
          </h1>
          <p className="text-sm text-[var(--ink-secondary)]" aria-live="polite">
            {isLoading
              ? "Loading products…"
              : `${data?.total ?? 0} ${data?.total === 1 ? "product" : "products"}`}
          </p>
        </div>

        <div className="flex w-full flex-wrap items-end gap-3 sm:w-auto">
          <div className="relative min-w-0 flex-1 sm:w-72 sm:flex-none">
            <Label htmlFor="catalog-search" className="sr-only">
              Search products
            </Label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-secondary)]"
              aria-hidden="true"
            />
            <Input
              id="catalog-search"
              type="search"
              placeholder="Search products"
              value={filters.search}
              onChange={(e) => update({ search: e.target.value })}
              className="pl-9"
            />
          </div>

          <div className="flex items-center gap-2">
            <Label htmlFor="catalog-sort" className="sr-only">
              Sort by
            </Label>
            <select
              id="catalog-sort"
              value={filters.sort}
              onChange={(e) =>
                update({ sort: isCatalogSort(e.target.value) ? e.target.value : "newest" })
              }
              className="h-10 cursor-pointer rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--ink-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <Button
            type="button"
            variant="outline"
            className="lg:hidden"
            aria-expanded={filtersOpen}
            aria-controls="catalog-filters"
            onClick={() => setFiltersOpen((open) => !open)}
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            Filters
            {activeFilterCount > 0 && (
              <span className="font-mono text-xs tabular-nums">({activeFilterCount})</span>
            )}
          </Button>
        </div>
      </header>

      <div className="mt-6 lg:grid lg:grid-cols-[260px_1fr] lg:gap-8">
        <aside
          id="catalog-filters"
          aria-label="Product filters"
          className={cn("mb-6 lg:mb-0 lg:block", filtersOpen ? "block" : "hidden")}
        >
          <Card className="space-y-6 p-5 lg:sticky lg:top-24">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--ink-primary)]">
                <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                Filters
              </h2>
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    update({ category: "", minPrice: "", maxPrice: "", minRating: 0 })
                  }
                  className="cursor-pointer rounded-sm text-xs font-medium text-[var(--accent-primary)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
                >
                  Clear
                </button>
              )}
            </div>

            <fieldset className="space-y-3">
              <legend className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
                Category
              </legend>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-pressed={filters.category === ""}
                  onClick={() => update({ category: "" })}
                  className={pillClass(filters.category === "")}
                >
                  All
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={filters.category === cat}
                    onClick={() => update({ category: cat })}
                    className={pillClass(filters.category === cat)}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset className="space-y-3">
              <legend className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
                Price (USD)
              </legend>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="catalog-min-price" className="text-xs">
                    Min
                  </Label>
                  <Input
                    id="catalog-min-price"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    placeholder="0"
                    value={filters.minPrice}
                    onChange={(e) => update({ minPrice: e.target.value })}
                    aria-invalid={priceRangeInvalid}
                    aria-describedby={priceRangeInvalid ? "catalog-price-error" : undefined}
                    className="font-mono tabular-nums"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="catalog-max-price" className="text-xs">
                    Max
                  </Label>
                  <Input
                    id="catalog-max-price"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    placeholder="Any"
                    value={filters.maxPrice}
                    onChange={(e) => update({ maxPrice: e.target.value })}
                    aria-invalid={priceRangeInvalid}
                    aria-describedby={priceRangeInvalid ? "catalog-price-error" : undefined}
                    className="font-mono tabular-nums"
                  />
                </div>
              </div>
              {priceRangeInvalid && (
                <p id="catalog-price-error" className="text-xs text-[var(--accent-danger)]">
                  Min price must be less than max price.
                </p>
              )}
            </fieldset>

            <fieldset className="space-y-3">
              <legend className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
                Minimum rating
              </legend>
              <div className="flex flex-wrap gap-2">
                {RATING_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={filters.minRating === option.value}
                    onClick={() => update({ minRating: option.value })}
                    className={pillClass(filters.minRating === option.value)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </fieldset>
          </Card>
        </aside>

        <section aria-label="Products" aria-busy={isLoading}>
          {error ? (
            <Card className="flex flex-col items-center gap-3 px-6 py-16 text-center">
              <p className="text-sm font-medium text-[var(--ink-primary)]">
                Could not load products
              </p>
              <p className="text-sm text-[var(--ink-secondary)]">{error}</p>
              <Button variant="outline" onClick={() => setReloadKey((k) => k + 1)}>
                Try again
              </Button>
            </Card>
          ) : isLoading ? (
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 6 }, (_, i) => (
                <ProductCardSkeleton key={i} />
              ))}
            </div>
          ) : items.length === 0 ? (
            <Card className="flex flex-col items-center gap-3 px-6 py-16 text-center">
              <p className="text-base font-semibold text-[var(--ink-primary)]">
                No products match these filters
              </p>
              <p className="max-w-sm text-sm text-[var(--ink-secondary)]">
                Try a different search term or widen the price and rating range.
              </p>
              <Button onClick={resetFilters}>Reset filters</Button>
            </Card>
          ) : (
            <>
              <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {items.map((product, index) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    priority={index < 3}
                    isAdding={pendingId === product.id}
                    onAddToCart={(p) => void addToCart(p)}
                  />
                ))}
              </div>

              {totalPages > 1 && (
                <nav
                  aria-label="Pagination"
                  className="mt-8 flex items-center justify-between border-t border-[var(--border-hairline)] pt-6"
                >
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={filters.page <= 1}
                    onClick={() => setFilters((f) => ({ ...f, page: f.page - 1 }))}
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    Previous
                  </Button>
                  <span className="font-mono text-xs tabular-nums text-[var(--ink-secondary)]">
                    Page {filters.page} of {totalPages}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={filters.page >= totalPages}
                    onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))}
                  >
                    Next
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </nav>
              )}
            </>
          )}
        </section>
      </div>

      <CartNoticeToast notice={notice} onDismiss={dismissNotice} />
    </div>
  );
}
