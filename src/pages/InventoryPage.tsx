import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { LayoutGrid, List, SlidersHorizontal, X } from 'lucide-react';
import { SHOWROOM_EASE } from '../components/ui/motion.tsx';
import { CarCard } from '../components/CarCard.tsx';
import { Button, Input, Label, Select, Skeleton } from '../components/ui/primitives.tsx';
import { filterCarsLocal } from '../lib/data-source.ts';
import { usePageMeta, useRouter } from '../lib/router.tsx';
import { formatCurrency } from '../lib/utils.ts';
import { useVehicleMedia } from '../lib/vehicle-media.tsx';
import type { CarFilterParams, PaginatedCarsResponse } from '../types/index.ts';

const PAGE_SIZE = 6;
const BODY_TYPES = ['All', 'SUV', 'Sedan', 'Hatchback', 'Coupe', 'Electric', 'Pickup'];
const FUELS = ['All', 'Petrol', 'Diesel', 'Hybrid', 'Electric'];
const TRANSMISSIONS = ['All', 'Automatic', 'Manual'];
const STATUSES = ['All', 'Available', 'Reserved', 'Sold'];
const YEARS = ['2020', '2021', '2022', '2023', '2024', '2025', '2026'];

export function InventoryPage() {
  usePageMeta(
    'Vehicle Inventory – AutoVista Motors',
    'Filter certified luxury SUVs, sedans, hatchbacks, and electric vehicles by brand, fuel type, transmission, year, and price.',
  );

  const { allCars } = useVehicleMedia();
  const ALL_MAKES = useMemo(
    () => Array.from(new Set(allCars.map((c) => c.make))).sort(),
    [allCars],
  );
  const { search, navigate } = useRouter();
  const initialParams = useMemo(() => new URLSearchParams(search), [search]);

  const [q, setQ] = useState(initialParams.get('q') ?? '');
  const [make, setMake] = useState(initialParams.get('make') ?? 'All');
  const [model, setModel] = useState(initialParams.get('model') ?? '');
  const [bodyType, setBodyType] = useState(initialParams.get('bodyType') ?? 'All');
  const [fuel, setFuel] = useState(initialParams.get('fuel') ?? 'All');
  const [transmission, setTransmission] = useState(initialParams.get('transmission') ?? 'All');
  const [status, setStatus] = useState(initialParams.get('status') ?? 'All');
  const [minYear, setMinYear] = useState(initialParams.get('minYear') ?? '2020');
  const [maxYear, setMaxYear] = useState(initialParams.get('maxYear') ?? '2026');
  const [maxPrice, setMaxPrice] = useState(Number(initialParams.get('maxPrice')) || 75000);
  const [sort, setSort] = useState<NonNullable<CarFilterParams['sort']>>(
    (initialParams.get('sort') as CarFilterParams['sort']) || 'featured',
  );
  const [page, setPage] = useState(Number(initialParams.get('page')) || 1);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const [data, setData] = useState<PaginatedCarsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  // Sync external URL query changes into filter state
  useEffect(() => {
    const sp = new URLSearchParams(search);
    setQ(sp.get('q') ?? '');
    setMake(sp.get('make') ?? 'All');
    setModel(sp.get('model') ?? '');
    setBodyType(sp.get('bodyType') ?? 'All');
    setFuel(sp.get('fuel') ?? 'All');
    setTransmission(sp.get('transmission') ?? 'All');
    setStatus(sp.get('status') ?? 'All');
    setMinYear(sp.get('minYear') ?? '2020');
    setMaxYear(sp.get('maxYear') ?? '2026');
    setMaxPrice(Number(sp.get('maxPrice')) || 75000);
    setSort((sp.get('sort') as CarFilterParams['sort']) || 'featured');
    setPage(Number(sp.get('page')) || 1);
  }, [search]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      const query = new URLSearchParams();
      if (q.trim()) query.set('q', q.trim());
      if (make !== 'All') query.set('make', make);
      if (model.trim()) query.set('model', model.trim());
      if (bodyType !== 'All') query.set('bodyType', bodyType);
      if (fuel !== 'All') query.set('fuel', fuel);
      if (transmission !== 'All') query.set('transmission', transmission);
      if (status !== 'All') query.set('status', status);
      if (minYear) query.set('minYear', minYear);
      if (maxYear) query.set('maxYear', maxYear);
      if (maxPrice < 75000) query.set('maxPrice', String(maxPrice));
      query.set('sort', sort);
      query.set('page', String(page));
      query.set('limit', String(PAGE_SIZE));

      const nextUrl = `/cars?${query.toString()}`;
      if (window.location.pathname + window.location.search !== nextUrl) {
        window.history.replaceState({}, '', nextUrl);
      }

      setData(
        filterCarsLocal(allCars, {
          q,
          make,
          model,
          bodyType,
          fuel,
          transmission,
          status,
          minYear: Number(minYear),
          maxYear: Number(maxYear),
          maxPrice,
          sort,
          page,
          limit: PAGE_SIZE,
        }),
      );
      setLoading(false);
    }, 100);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [allCars, q, make, model, bodyType, fuel, transmission, status, minYear, maxYear, maxPrice, sort, page]);

  const resetFilters = () => {
    setQ('');
    setMake('All');
    setModel('');
    setBodyType('All');
    setFuel('All');
    setTransmission('All');
    setStatus('All');
    setMinYear('2020');
    setMaxYear('2026');
    setMaxPrice(75000);
    setSort('featured');
    setPage(1);
    navigate('/cars', { replace: true });
  };

  const activeFilterCount =
    (q ? 1 : 0) +
    (make !== 'All' ? 1 : 0) +
    (model ? 1 : 0) +
    (bodyType !== 'All' ? 1 : 0) +
    (fuel !== 'All' ? 1 : 0) +
    (transmission !== 'All' ? 1 : 0) +
    (status !== 'All' ? 1 : 0) +
    (maxPrice < 75000 ? 1 : 0) +
    (minYear !== '2021' || maxYear !== '2026' ? 1 : 0);

  const filtersContent = (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-base font-semibold text-white">
          Filters {activeFilterCount > 0 ? `(${activeFilterCount})` : ''}
        </h2>
        {activeFilterCount > 0 && (
          <button
            type="button"
            onClick={resetFilters}
            className="text-xs text-[#E11D2E] hover:underline cursor-pointer"
          >
            Reset all
          </button>
        )}
      </div>

      <div>
        <Label htmlFor="inv-search">Keyword</Label>
        <Input
          id="inv-search"
          type="search"
          placeholder="Search make, model, color..."
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
        />
      </div>

      <div>
        <Label htmlFor="inv-make">Brand</Label>
        <Select
          id="inv-make"
          value={make}
          onChange={(e) => {
            setMake(e.target.value);
            setPage(1);
          }}
        >
          <option value="All">All Brands</option>
          {ALL_MAKES.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </Select>
      </div>

      <div>
        <span className="block text-xs font-medium text-zinc-300 mb-2">Body Type</span>
        <div className="flex flex-wrap gap-1.5">
          {BODY_TYPES.map((bt) => (
            <button
              key={bt}
              type="button"
              onClick={() => {
                setBodyType(bt);
                setPage(1);
              }}
              className={`h-8 px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                bodyType === bt
                  ? 'bg-[#E11D2E] text-white'
                  : 'bg-white/[0.05] text-zinc-300 hover:bg-white/[0.1] hover:text-white'
              }`}
            >
              {bt}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="inv-fuel">Fuel</Label>
          <Select
            id="inv-fuel"
            value={fuel}
            onChange={(e) => {
              setFuel(e.target.value);
              setPage(1);
            }}
          >
            {FUELS.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="inv-trans">Transmission</Label>
          <Select
            id="inv-trans"
            value={transmission}
            onChange={(e) => {
              setTransmission(e.target.value);
              setPage(1);
            }}
          >
            {TRANSMISSIONS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="inv-min-year">Min Year</Label>
          <Select
            id="inv-min-year"
            value={minYear}
            onChange={(e) => {
              setMinYear(e.target.value);
              setPage(1);
            }}
          >
            {YEARS.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="inv-max-year">Max Year</Label>
          <Select
            id="inv-max-year"
            value={maxYear}
            onChange={(e) => {
              setMaxYear(e.target.value);
              setPage(1);
            }}
          >
            {YEARS.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between text-xs mb-2">
          <label htmlFor="inv-price" className="font-medium text-zinc-300">
            Max Price
          </label>
          <span className="font-medium text-white tabular-nums">
            {maxPrice >= 75000 ? 'Any' : formatCurrency(maxPrice)}
          </span>
        </div>
        <input
          id="inv-price"
          type="range"
          min={12000}
          max={75000}
          step={1500}
          value={maxPrice}
          onChange={(e) => {
            setMaxPrice(Number(e.target.value));
            setPage(1);
          }}
          className="av-slider"
        />
        <div className="flex justify-between text-[11px] text-zinc-500 mt-1.5 tabular-nums">
          <span>$12k</span>
          <span>$45k</span>
          <span>$75k</span>
        </div>
      </div>

      <div>
        <Label htmlFor="inv-status">Availability Status</Label>
        <Select
          id="inv-status"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
        >
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </Select>
      </div>
    </div>
  );

  return (
    <div className="pt-28 pb-24 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
      <div className="mb-10">
        <p className="text-sm font-medium text-[#E11D2E]">Showroom Inventory</p>
        <h1 className="mt-1 font-display text-3xl sm:text-5xl font-bold tracking-tight text-white">
          Explore Certified Vehicles
        </h1>
        <p className="mt-3 text-base text-zinc-400 max-w-2xl">
          Every car listed is inspected, title-verified, and ready for a private test drive or
          enclosed delivery.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:block lg:col-span-3 glass-panel rounded-xl p-6 sticky top-24">
          {filtersContent}
        </aside>

        {/* Results Column */}
        <div className="lg:col-span-9 space-y-6">
          {/* Toolbar */}
          <div className="glass-panel rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
            <div className="flex items-center justify-between sm:justify-start gap-3">
              <button
                type="button"
                onClick={() => setMobileFiltersOpen(true)}
                className="lg:hidden inline-flex items-center gap-2 h-10 px-3.5 rounded-lg border border-white/15 text-xs font-medium text-white cursor-pointer whitespace-nowrap"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
              </button>
              <p className="text-sm text-zinc-300 tabular-nums whitespace-nowrap">
                {loading ? 'Loading inventory…' : `${data?.total ?? 0} vehicles`}
              </p>
            </div>

            <div className="flex items-center gap-2.5 sm:gap-3 w-full sm:w-auto">
              <div className="flex-1 sm:w-44 sm:flex-none min-w-0">
                <Select
                  aria-label="Sort vehicles"
                  value={sort}
                  onChange={(e) => {
                    setSort(e.target.value as NonNullable<CarFilterParams['sort']>);
                    setPage(1);
                  }}
                  className="h-10 sm:h-9 text-xs"
                >
                  <option value="featured">Featured First</option>
                  <option value="price_asc">Price: Low to High</option>
                  <option value="price_desc">Price: High to Low</option>
                  <option value="year_desc">Year: Newest First</option>
                  <option value="mileage_asc">Mileage: Lowest First</option>
                </Select>
              </div>
              <div
                role="group"
                aria-label="Layout toggle"
                className="inline-flex items-center p-1 rounded-lg bg-white/[0.05] border border-white/[0.08]"
              >
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  aria-label="Grid view"
                  aria-pressed={viewMode === 'grid'}
                  className={`h-7 w-7 rounded flex items-center justify-center transition-colors cursor-pointer ${
                    viewMode === 'grid'
                      ? 'bg-[#E11D2E] text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  aria-label="List view"
                  aria-pressed={viewMode === 'list'}
                  className={`h-7 w-7 rounded flex items-center justify-center transition-colors cursor-pointer ${
                    viewMode === 'list'
                      ? 'bg-[#E11D2E] text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <List className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Skeleton / Results / Empty */}
          {loading ? (
            <div
              className={
                viewMode === 'grid'
                  ? 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6'
                  : 'space-y-4'
              }
            >
              {Array.from({ length: PAGE_SIZE }).map((_, idx) => (
                <div key={idx} className="glass-panel rounded-xl overflow-hidden p-4 space-y-4">
                  <Skeleton className="aspect-[4/3] w-full" />
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="h-6 w-3/4" />
                  <Skeleton className="h-5 w-1/3" />
                </div>
              ))}
            </div>
          ) : data && data.items.length > 0 ? (
            <>
              <div
                className={
                  viewMode === 'grid'
                    ? 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6'
                    : 'space-y-5'
                }
              >
                {data.items.map((car) => (
                  <CarCard key={car.id} car={car} layout={viewMode} />
                ))}
              </div>

              {/* Pagination */}
              {data.totalPages > 1 && (
                <div className="pt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-white/[0.08]">
                  <p className="text-xs text-zinc-400 tabular-nums">
                    Page {data.page} of {data.totalPages}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={data.page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      Previous
                    </Button>
                    {Array.from({ length: data.totalPages }).map((_, i) => {
                      const num = i + 1;
                      return (
                        <button
                          key={num}
                          type="button"
                          onClick={() => setPage(num)}
                          className={`h-9 w-9 rounded-lg text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                            data.page === num
                              ? 'bg-[#E11D2E] text-white'
                              : 'border border-white/12 text-zinc-300 hover:bg-white/[0.06]'
                          }`}
                        >
                          {num}
                        </button>
                      );
                    })}
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={data.page >= data.totalPages}
                      onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="glass-panel rounded-xl py-16 px-6 text-center space-y-4">
              <h3 className="font-display text-xl font-semibold text-white">
                No vehicles match those filters
              </h3>
              <p className="text-sm text-zinc-400 max-w-md mx-auto">
                Try increasing your max price, clearing the keyword search, or resetting filters to
                view all {allCars.length} vehicles.
              </p>
              <Button onClick={resetFilters} variant="primary" size="md">
                Reset All Filters
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Animated Mobile Filter Drawer */}
      <AnimatePresence>
        {mobileFiltersOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Filter inventory"
            className="fixed inset-0 z-50 lg:hidden flex"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="absolute inset-0 bg-black/75 backdrop-blur-sm"
              onClick={() => setMobileFiltersOpen(false)}
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.28, ease: SHOWROOM_EASE }}
              className="relative z-10 w-[88vw] max-w-xs bg-[#0E0E14] border-r border-white/10 h-full overflow-y-auto p-6"
            >
              <div className="flex items-center justify-between pb-4 mb-5 border-b border-white/10">
                <span className="font-display text-lg font-semibold text-white">Filter Cars</span>
                <button
                  type="button"
                  onClick={() => setMobileFiltersOpen(false)}
                  aria-label="Close filters"
                  className="h-10 w-10 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              {filtersContent}
              <Button className="w-full mt-6" onClick={() => setMobileFiltersOpen(false)}>
                Show Results
              </Button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
