import { useState } from 'react';
import { ArrowUpRight, ExternalLink, Search } from 'lucide-react';
import { Button, Input, Select, Skeleton } from '../components/ui/primitives.tsx';
import { VehicleImage } from '../components/VehicleImage.tsx';
import { Link, usePageMeta } from '../lib/router.tsx';
import { calculateEmi, formatCurrency, formatNumber } from '../lib/utils.ts';
import { useVehicleMedia } from '../lib/vehicle-media.tsx';
import type { Car } from '../types/index.ts';

interface ResearchResult {
  title: string;
  url: string;
  snippet: string;
}

interface ResearchResponse {
  source: 'live' | 'catalog';
  summary: string;
  results: ResearchResult[];
  relatedCars: Car[];
}

const SUGGESTED_QUERIES = [
  'Toyota Fortuner Legender reliability',
  'Tesla Model 3 vs Model Y',
  'Best hybrid SUV under $40k',
  'Honda Civic RS specs',
];

export function ComparePage() {
  usePageMeta(
    'Compare & Research Vehicles – AutoVista Motors',
    'Compare up to three showroom vehicles side-by-side and search vehicle reviews, specs, and pricing benchmarks.',
  );

  const { allCars, getPrimaryImage } = useVehicleMedia();
  const [selectedIds, setSelectedIds] = useState<[string, string, string]>([
    'AV-002',
    'AV-014',
    'AV-015',
  ]);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [research, setResearch] = useState<ResearchResponse | null>(null);
  const [researchError, setResearchError] = useState('');

  const comparedCars = selectedIds.map(
    (id) => allCars.find((c) => c.id === id) ?? allCars[0],
  );

  const updateSlot = (slotIdx: 0 | 1 | 2, carId: string) => {
    setSelectedIds((prev) => {
      const next: [string, string, string] = [...prev];
      next[slotIdx] = carId;
      return next;
    });
  };

  const runResearch = async (overrideQuery?: string) => {
    const q = (overrideQuery ?? query).trim();
    if (!q) return;
    setQuery(q);
    setSearching(true);
    setResearchError('');
    try {
      const res = await fetch('/api/research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Search failed');
      setResearch(json as ResearchResponse);
    } catch (err) {
      setResearchError((err as Error).message || 'Could not complete search right now.');
    } finally {
      setSearching(false);
    }
  };

  const specRows: { label: string; render: (car: Car) => string }[] = [
    { label: 'Car ID', render: (c) => c.id },
    { label: 'Year', render: (c) => String(c.year) },
    { label: 'Price', render: (c) => formatCurrency(c.price) },
    {
      label: 'Est. Monthly EMI (20% down · 60 mo)',
      render: (c) => `${formatCurrency(calculateEmi(c.price, Math.round(c.price * 0.2), 6.49, 60).monthlyPayment)}/mo`,
    },
    { label: 'Mileage', render: (c) => `${formatNumber(c.mileage)} mi` },
    { label: 'Body Type', render: (c) => c.bodyType },
    { label: 'Fuel', render: (c) => c.fuel },
    { label: 'Transmission', render: (c) => c.transmission },
    { label: 'Horsepower', render: (c) => `${c.horsepower} hp` },
    { label: '0–60 mph', render: (c) => c.acceleration },
    { label: 'Drivetrain', render: (c) => c.drivetrain },
    { label: 'Exterior Color', render: (c) => c.color },
    { label: 'Seating', render: (c) => `${c.seats} Seats` },
    { label: 'Status', render: (c) => c.status },
  ];

  return (
    <div className="pt-28 pb-24 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-20">
      <div className="max-w-2xl">
        <p className="text-sm font-medium text-[#E11D2E]">Side-by-Side Decision Tools</p>
        <h1 className="mt-1 font-display text-3xl sm:text-5xl font-bold tracking-tight text-white">
          Compare & Research Vehicles
        </h1>
        <p className="mt-4 text-base text-zinc-400 leading-relaxed">
          Line up any three cars from our inventory to compare monthly payments, performance, and
          equipment—or search specs and market insights below.
        </p>
      </div>

      {/* Side-by-Side Comparison Matrix */}
      <section className="glass-panel rounded-2xl overflow-hidden">
        <div className="p-5 sm:p-6 border-b border-white/[0.08] grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
          <div className="hidden md:block">
            <p className="font-display text-base font-semibold text-white">Select Vehicles</p>
            <p className="text-xs text-zinc-400 mt-1">All {allCars.length} showroom listings available</p>
          </div>
          {([0, 1, 2] as const).map((slotIdx) => (
            <div key={slotIdx}>
              <label
                htmlFor={`cmp-slot-${slotIdx}`}
                className="block text-xs font-medium text-zinc-400 mb-1.5"
              >
                Vehicle {slotIdx + 1}
              </label>
              <Select
                id={`cmp-slot-${slotIdx}`}
                value={selectedIds[slotIdx]}
                onChange={(e) => updateSlot(slotIdx, e.target.value)}
              >
                {allCars.map((car) => (
                  <option key={car.id} value={car.id}>
                    {car.id} · {car.year} {car.make} {car.model}
                  </option>
                ))}
              </Select>
            </div>
          ))}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left border-collapse">
            <thead>
              <tr className="border-b border-white/[0.08]">
                <th className="p-5 w-56 align-bottom text-xs font-medium text-zinc-400">
                  Specification
                </th>
                {comparedCars.map((car, idx) => (
                  <th key={`${car.id}-${idx}`} className="p-5 align-top">
                    <Link href={`/cars/${car.id}`} className="group block">
                      <div className="aspect-[16/10] rounded-lg overflow-hidden bg-[#0E0E14] border border-white/[0.08] mb-3">
                        <VehicleImage
                          src={getPrimaryImage(car)}
                          car={car}
                          alt={`${car.year} ${car.make} ${car.model}`}
                          className="w-full h-full transition-transform duration-300 group-hover:scale-105"
                        />
                      </div>
                      <p className="text-xs font-normal text-zinc-400">
                        {car.year} · {car.make}
                      </p>
                      <p className="font-display text-base font-semibold text-white group-hover:text-[#E11D2E] transition-colors mt-0.5">
                        {car.model}
                      </p>
                    </Link>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] text-sm">
              {specRows.map((row) => (
                <tr key={row.label} className="hover:bg-white/[0.02] transition-colors">
                  <td className="px-5 py-3.5 text-zinc-400">{row.label}</td>
                  {comparedCars.map((car, idx) => (
                    <td
                      key={`${row.label}-${car.id}-${idx}`}
                      className={`px-5 py-3.5 tabular-nums ${
                        row.label === 'Price' ? 'font-display font-semibold text-white text-base' : 'text-zinc-200'
                      }`}
                    >
                      {row.render(car)}
                    </td>
                  ))}
                </tr>
              ))}
              <tr>
                <td className="p-5" />
                {comparedCars.map((car, idx) => (
                  <td key={`cta-${car.id}-${idx}`} className="p-5">
                    <Link
                      href={`/test-drive?car=${encodeURIComponent(car.id)}`}
                      className="inline-flex items-center justify-center w-full h-10 rounded-lg bg-[#E11D2E] hover:bg-[#C81726] text-xs font-medium text-white transition-colors whitespace-nowrap"
                    >
                      Book Test Drive
                    </Link>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Web Research Search (`web_search`) */}
      <section className="pt-14 border-t border-white/[0.06] space-y-6">
        <div>
          <p className="text-sm font-medium text-[#E11D2E]">Vehicle Research</p>
          <h2 className="mt-1 font-display text-3xl font-bold text-white">
            Search Reviews, Specs & Benchmarks
          </h2>
          <p className="mt-2 text-sm text-zinc-400 max-w-2xl">
            Ask about any vehicle in our showroom—when live web search is connected via Tavily, it
            pulls external automotive reviews; otherwise it synthesizes instant comparisons from
            our catalog.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runResearch();
          }}
          className="glass-panel rounded-xl p-4 flex flex-col sm:flex-row gap-3"
        >
          <Input
            type="search"
            aria-label="Search vehicle reviews and specs"
            placeholder="e.g. Toyota Fortuner Legender reliability or Best hybrid SUV under $40k"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="flex-1"
          />
          <Button type="submit" disabled={searching || !query.trim()}>
            <Search className="h-4 w-4" aria-hidden="true" />
            {searching ? 'Searching…' : 'Search'}
          </Button>
        </form>

        <div className="flex flex-wrap gap-2">
          {SUGGESTED_QUERIES.map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => runResearch(sample)}
              className="px-3 py-1.5 rounded-lg border border-white/12 bg-white/[0.03] hover:border-[#E11D2E]/60 text-xs text-zinc-300 hover:text-white transition-colors cursor-pointer"
            >
              {sample}
            </button>
          ))}
        </div>

        {researchError && <p className="text-sm text-red-400">{researchError}</p>}

        {searching && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
        )}

        {!searching && research && (
          <div className="space-y-5">
            <div className="glass-panel rounded-xl p-6">
              <p className="text-xs font-medium text-[#E11D2E] mb-2">
                {research.source === 'live' ? 'Live Web Summary' : 'Showroom Research Summary'}
              </p>
              <p className="text-sm sm:text-base text-zinc-200 leading-relaxed">
                {research.summary}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {research.results.map((item, idx) => {
                const isExternal = item.url.startsWith('http');
                return (
                  <div
                    key={idx}
                    className="glass-panel rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-white/25 transition-colors"
                  >
                    <div>
                      <h3 className="font-display text-base font-semibold text-white">
                        {item.title}
                      </h3>
                      <p className="mt-2 text-xs sm:text-sm text-zinc-400 leading-relaxed line-clamp-4">
                        {item.snippet}
                      </p>
                    </div>
                    {isExternal ? (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E11D2E] hover:underline"
                      >
                        Read source
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    ) : (
                      <Link
                        href={item.url}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E11D2E] hover:underline"
                      >
                        View vehicle details
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
