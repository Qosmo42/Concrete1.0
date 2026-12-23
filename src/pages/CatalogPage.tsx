import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Search, SlidersHorizontal } from 'lucide-react';
import {
  getCategoryBySlug,
  OCCASION_COLLECTIONS,
  PRODUCT_CATEGORIES,
  PRODUCTS,
} from '../data/catalog';
import { filterAndSortProducts, formatUsd, type SortOption } from '../utils/commerce';
import { usePageMeta } from '../context/StoreContext';
import { ProductCard } from '../components/ProductCard';
import { CakeImage } from '../components/CakeImage';

const PAGE_SIZE = 8;
const MAX_PRICE_USD = 450;

export function CatalogPage({ mode }: { mode?: 'occasions-hub' }) {
  const { slug } = useParams<{ slug: string }>();
  const [searchParams, setSearchParams] = useSearchParams();

  const isOccasionsHub = mode === 'occasions-hub' || slug === 'occasions';
  const categorySlug = slug && slug !== 'all' && slug !== 'occasions' ? slug : 'all';
  const meta = categorySlug !== 'all' ? getCategoryBySlug(categorySlug) : undefined;

  const [availability, setAvailability] = useState<'all' | 'today' | 'preorder'>('all');
  const [maxPrice, setMaxPrice] = useState<number>(MAX_PRICE_USD);
  const [sort, setSort] = useState<SortOption>('featured');
  const [query, setQuery] = useState(searchParams.get('q') ?? '');
  const [page, setPage] = useState(1);

  useEffect(() => {
    setQuery(searchParams.get('q') ?? '');
    setPage(1);
  }, [slug, searchParams]);

  const pageTitle = isOccasionsHub
    ? 'Cakes by Occasion'
    : meta?.title ?? 'All Celebration Cakes';
  const pageDesc = isOccasionsHub
    ? 'Curated celebration cakes for birthdays, weddings, anniversaries, corporate events, graduations, and baby showers.'
    : meta?.description ??
      'Browse freshly baked buttercream cakes, dessert cakes, cake in a can, loaf cakes, and celebration treats ready for same-day delivery.';

  usePageMeta(`${pageTitle} | OneBakeVilla`, pageDesc);

  const filtered = useMemo(
    () =>
      filterAndSortProducts(PRODUCTS, {
        category: categorySlug,
        availability,
        maxPrice,
        query,
        sort,
      }),
    [categorySlug, availability, maxPrice, query, sort]
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedProducts = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  if (isOccasionsHub) {
    return (
      <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-12">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#47180e] dark:text-[#E8A889] mb-2">
            Collections
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#1A1715] dark:text-[#F5EFEA]">
            Cakes for Every Occasion
          </h1>
          <p className="text-sm sm:text-base text-[#6B625B] dark:text-[#BFAEA6] mt-3 leading-relaxed">
            Whether you are hosting an intimate birthday dinner, a 200-guest wedding reception, or a corporate milestone, choose an occasion below.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {OCCASION_COLLECTIONS.map((occ) => (
            <Link
              key={occ.slug}
              to={`/collections/${occ.slug}`}
              className="group rounded-2xl overflow-hidden bg-[#F8F4EE] dark:bg-[#1D1310] border border-black/[0.06] dark:border-white/[0.08] flex flex-col hover:shadow-md transition-all"
            >
              <div className="aspect-[4/3] overflow-hidden">
                <CakeImage
                  src={occ.image}
                  alt={occ.title}
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
              </div>
              <div className="p-6 flex-1 flex flex-col justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-[#47180e] dark:text-[#E8A889]">{occ.eyebrow}</p>
                  <h2 className="font-display text-xl font-bold text-[#1A1715] dark:text-[#F5EFEA] mt-1">
                    {occ.title}
                  </h2>
                  <p className="text-sm text-[#6B625B] dark:text-[#BFAEA6] mt-1.5 leading-relaxed">{occ.description}</p>
                </div>
                <p className="tabular-nums text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA] pt-3 border-t border-black/[0.06] dark:border-white/[0.08]">
                  {occ.startingPrice ? `Starting from ${formatUsd(occ.startingPrice)}` : 'Custom Studio Pricing'} →
                </p>
              </div>
            </Link>
          ))}
        </div>

        <div className="pt-8 border-t border-black/10 dark:border-white/10">
          <h2 className="font-display text-2xl font-bold text-[#1A1715] dark:text-[#F5EFEA] mb-6">
            Shop by Cake Style &amp; Treats
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {PRODUCT_CATEGORIES.map((cat) => (
              <Link
                key={cat.slug}
                to={`/collections/${cat.slug}`}
                className="p-4 rounded-xl bg-white dark:bg-[#1A110E] border border-black/10 dark:border-white/10 hover:border-[#47180e] dark:hover:border-[#E8A889] hover:text-[#47180e] dark:hover:text-[#E8A889] transition-colors"
              >
                <p className="font-display text-sm font-bold">{cat.title}</p>
                {cat.startingPrice && (
                  <p className="tabular-nums text-xs text-[#6B625B] dark:text-[#BFAEA6] mt-1">
                    From {formatUsd(cat.startingPrice)}
                  </p>
                )}
              </Link>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12">
      <div className="mb-8 flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-black/[0.08] dark:border-white/[0.08]">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#47180e] dark:text-[#E8A889] mb-1.5">
            {meta?.eyebrow ?? 'OneBakeVilla Collection'}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#1A1715] dark:text-[#F5EFEA]">
            {pageTitle}
          </h1>
          <p className="text-sm sm:text-base text-[#6B625B] dark:text-[#BFAEA6] mt-2 leading-relaxed">{pageDesc}</p>
        </div>
      </div>

      {/* Category Quick Switcher */}
      <div className="flex items-center gap-2 overflow-x-auto pb-4 mb-6">
        <Link
          to="/collections/all"
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
            categorySlug === 'all'
              ? 'bg-[#47180e] dark:bg-[#7D2E1D] text-white'
              : 'bg-[#F8F4EE] dark:bg-[#1D1310] text-[#6B625B] dark:text-[#BFAEA6] hover:text-[#1A1715] dark:hover:text-[#F5EFEA]'
          }`}
        >
          All Cakes
        </Link>
        {[...PRODUCT_CATEGORIES, ...OCCASION_COLLECTIONS].map((c) => (
          <Link
            key={c.slug}
            to={`/collections/${c.slug}`}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              categorySlug === c.slug
                ? 'bg-[#47180e] dark:bg-[#7D2E1D] text-white'
                : 'bg-[#F8F4EE] dark:bg-[#1D1310] text-[#6B625B] dark:text-[#BFAEA6] hover:text-[#1A1715] dark:hover:text-[#F5EFEA]'
            }`}
          >
            {c.title}
          </Link>
        ))}
      </div>

      {/* Filters & Sorting Bar */}
      <div className="bg-[#F8F4EE] dark:bg-[#1D1310] rounded-2xl p-4 sm:p-5 mb-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4 items-end border border-transparent dark:border-white/[0.06]">
        <div className="lg:col-span-4">
          <label htmlFor="catalog-search" className="block text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA] mb-1.5">
            Search Cakes
          </label>
          <div className="relative">
            <Search className="w-4 h-4 text-[#6B625B] dark:text-[#BFAEA6] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              id="catalog-search"
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
                if (e.target.value) {
                  setSearchParams({ q: e.target.value });
                } else {
                  setSearchParams({});
                }
              }}
              placeholder="Search name, flavour, or style..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA] border border-black/15 dark:border-white/15 focus:outline-none focus:border-[#47180e] dark:focus:border-[#E8A889]"
            />
          </div>
        </div>

        <div className="lg:col-span-3">
          <label htmlFor="catalog-availability" className="block text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA] mb-1.5">
            Availability
          </label>
          <select
            id="catalog-availability"
            value={availability}
            onChange={(e) => {
              setAvailability(e.target.value as typeof availability);
              setPage(1);
            }}
            className="w-full px-3 py-2 text-sm rounded-lg bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA] border border-black/15 dark:border-white/15"
          >
            <option value="all">All Availability</option>
            <option value="today">Ready Today (Same-Day)</option>
            <option value="preorder">24h–48h Made to Order</option>
          </select>
        </div>

        <div className="lg:col-span-3">
          <label htmlFor="catalog-price" className="block text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA] mb-1.5">
            Max Price: <span className="tabular-nums text-[#47180e] dark:text-[#E8A889]">{formatUsd(maxPrice)}</span>
          </label>
          <input
            id="catalog-price"
            type="range"
            min={10}
            max={MAX_PRICE_USD}
            step={5}
            value={maxPrice}
            onChange={(e) => {
              setMaxPrice(Number(e.target.value));
              setPage(1);
            }}
            className="w-full accent-[#47180e] dark:accent-[#E8A889]"
          />
        </div>

        <div className="lg:col-span-2">
          <label htmlFor="catalog-sort" className="block text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA] mb-1.5">
            Sort By
          </label>
          <select
            id="catalog-sort"
            value={sort}
            onChange={(e) => setSort(e.target.value as SortOption)}
            className="w-full px-3 py-2 text-sm rounded-lg bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA] border border-black/15 dark:border-white/15"
          >
            <option value="featured">Featured</option>
            <option value="price-asc">Price: Low to High</option>
            <option value="price-desc">Price: High to Low</option>
          </select>
        </div>
      </div>

      <div className="flex items-center justify-between mb-6 text-xs text-[#6B625B] dark:text-[#BFAEA6]">
        <p className="inline-flex items-center gap-1.5">
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span className="tabular-nums">
            Showing {pagedProducts.length} of {filtered.length} products
          </span>
        </p>
        {(availability !== 'all' || maxPrice < MAX_PRICE_USD || query) && (
          <button
            type="button"
            onClick={() => {
              setAvailability('all');
              setMaxPrice(MAX_PRICE_USD);
              setQuery('');
              setSearchParams({});
              setPage(1);
            }}
            className="font-semibold text-[#47180e] dark:text-[#E8A889] hover:underline cursor-pointer"
          >
            Reset filters
          </button>
        )}
      </div>

      {pagedProducts.length === 0 ? (
        <div className="py-16 text-center bg-[#F8F4EE] dark:bg-[#1D1310] rounded-2xl space-y-3">
          <p className="font-display text-xl font-bold text-[#1A1715] dark:text-[#F5EFEA]">No matching cakes found</p>
          <p className="text-sm text-[#6B625B] dark:text-[#BFAEA6]">
            Try broadening your price range or clearing your search filters to explore more cakes.
          </p>
          <div className="pt-2 flex justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                setAvailability('all');
                setMaxPrice(MAX_PRICE_USD);
                setQuery('');
                setSearchParams({});
              }}
              className="px-4 py-2 rounded-lg border border-black/15 dark:border-white/15 bg-white dark:bg-[#1A110E] text-xs font-semibold cursor-pointer"
            >
              Clear Filters
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {pagedProducts.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <nav aria-label="Catalog pagination" className="mt-10 flex items-center justify-center gap-2">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="px-3.5 py-2 rounded-lg border border-black/15 dark:border-white/15 text-xs font-semibold disabled:opacity-40 cursor-pointer"
          >
            Previous
          </button>
          {Array.from({ length: totalPages }).map((_, idx) => {
            const num = idx + 1;
            return (
              <button
                key={num}
                type="button"
                onClick={() => setPage(num)}
                aria-current={safePage === num ? 'page' : undefined}
                className={`tabular-nums w-9 h-9 rounded-lg text-xs font-semibold cursor-pointer ${
                  safePage === num
                    ? 'bg-[#47180e] dark:bg-[#7D2E1D] text-white'
                    : 'border border-black/15 dark:border-white/15 text-[#1A1715] dark:text-[#F5EFEA] hover:bg-[#F8F4EE] dark:hover:bg-[#271A16]'
                }`}
              >
                {num}
              </button>
            );
          })}
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="px-3.5 py-2 rounded-lg border border-black/15 dark:border-white/15 text-xs font-semibold disabled:opacity-40 cursor-pointer"
          >
            Next
          </button>
        </nav>
      )}
    </div>
  );
}
