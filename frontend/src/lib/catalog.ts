export type CatalogSort = "newest" | "price_asc" | "price_desc" | "rating_desc";

export const SORT_OPTIONS: { value: CatalogSort; label: string }[] = [
  { value: "newest", label: "Newest" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
  { value: "rating_desc", label: "Top rated" },
];

export const RATING_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: "Any" },
  { value: 3, label: "3+" },
  { value: 4, label: "4+" },
  { value: 4.5, label: "4.5+" },
];

export const LOW_STOCK_THRESHOLD = 10;
export const MAX_CART_QUANTITY = 99;
export const CATALOG_PAGE_SIZE = 12;

export function isCatalogSort(value: unknown): value is CatalogSort {
  return SORT_OPTIONS.some((option) => option.value === value);
}

export interface CatalogFilters {
  search: string;
  category: string;
  minPrice: string;
  maxPrice: string;
  minRating: number;
  sort: CatalogSort;
  page: number;
}

export const DEFAULT_FILTERS: CatalogFilters = {
  search: "",
  category: "",
  minPrice: "",
  maxPrice: "",
  minRating: 0,
  sort: "newest",
  page: 1,
};

type RawParams = Record<string, string | string[] | undefined>;

function firstParam(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

/** Parses /products URL search params into catalog filters (safe on server and client). */
export function filtersFromParams(params: RawParams): CatalogFilters {
  const sort = firstParam(params.sort);
  const minRating = Number(firstParam(params.minRating));
  const page = Number(firstParam(params.page));
  return {
    search: firstParam(params.search),
    category: firstParam(params.category),
    minPrice: firstParam(params.minPrice),
    maxPrice: firstParam(params.maxPrice),
    minRating: RATING_OPTIONS.some((o) => o.value === minRating) ? minRating : 0,
    sort: isCatalogSort(sort) ? sort : "newest",
    page: Number.isInteger(page) && page > 0 ? page : 1,
  };
}

const priceFormatter =new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

export function formatPrice(value: number): string {
  return priceFormatter.format(value);
}

/**
 * next/image only optimizes hosts listed in next.config.ts. Seller-supplied
 * image URLs may point elsewhere, so those render unoptimized instead of
 * throwing at runtime.
 */
const OPTIMIZED_IMAGE_HOSTS = new Set(["images.unsplash.com"]);

export function canOptimizeImage(src: string): boolean {
  try {
    const url = new URL(src);
    return url.protocol === "https:" && OPTIMIZED_IMAGE_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

/** Link styled like the outline Button primitive (a <button> cannot nest inside <a>). */
export const outlineLinkButtonClass =
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm font-medium text-[var(--ink-primary)] transition-colors duration-150 hover:bg-[var(--bg-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-canvas)] cursor-pointer";
