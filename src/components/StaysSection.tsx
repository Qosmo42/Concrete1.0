import { useEffect, useMemo, useRef, useState } from "react";
import type { StayProperty } from "../data/properties";
import {
  matchesPriceTier,
  type CurrencyCode,
  type PriceTierFilter,
  type SortOption,
} from "../utils/booking";
import StayCard from "./StayCard";

interface StaysSectionProps {
  properties: StayProperty[];
  currency: CurrencyCode;
  favorites: string[];
  onToggleFavorite: (id: string) => void;
  onOpenProperty: (property: StayProperty, rect: DOMRect) => void;
  activeDestination: string;
  onResetDestination?: () => void;
}

export default function StaysSection({
  properties,
  currency,
  favorites,
  onToggleFavorite,
  onOpenProperty,
  activeDestination,
  onResetDestination,
}: StaysSectionProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const [inView, setInView] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [category, setCategory] = useState<string>("All");
  const [priceTier, setPriceTier] = useState<PriceTierFilter>("all");
  const [sortBy, setSortBy] = useState<SortOption>("recommended");

  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { threshold: 0.1 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const categories = ["All", "Villa", "Teak House", "Condo", "Suite", "Residence", "Resort"];

  const priceTiers: { id: PriceTierFilter; label: string }[] =
    currency === "INR"
      ? [
          { id: "all", label: "All Prices" },
          { id: "budget", label: "Under ₹15,000" },
          { id: "mid", label: "₹15,000 – ₹1L" },
          { id: "luxury", label: "Above ₹1L" },
        ]
      : [
          { id: "all", label: "All Prices" },
          { id: "budget", label: "Under $180" },
          { id: "mid", label: "$180 – $1,200" },
          { id: "luxury", label: "Above $1,200" },
        ];

  const isWorldSelection = useMemo(() => {
    if (activeDestination === "Bangkok") return false;
    return !properties.some((p) =>
      p.area.toLowerCase().includes(activeDestination.toLowerCase())
    );
  }, [properties, activeDestination]);

  const displayList = useMemo(() => {
    const filtered = properties.filter((p) => {
      const matchCat = category === "All" || p.category === category;
      const matchDest =
        activeDestination === "Bangkok" ||
        isWorldSelection ||
        p.area.toLowerCase().includes(activeDestination.toLowerCase());
      const matchPrice = matchesPriceTier(p.price, priceTier);
      return matchCat && matchDest && matchPrice;
    });

    const sorted = [...filtered];
    if (sortBy === "price-asc") {
      sorted.sort((a, b) => a.price - b.price);
    } else if (sortBy === "price-desc") {
      sorted.sort((a, b) => b.price - a.price);
    } else if (sortBy === "rating-desc") {
      sorted.sort((a, b) => b.ratingNum - a.ratingNum || b.reviewCount - a.reviewCount);
    }
    return sorted;
  }, [properties, category, activeDestination, isWorldSelection, priceTier, sortBy]);

  const handleResetFilters = () => {
    setCategory("All");
    setPriceTier("all");
    setSortBy("recommended");
    onResetDestination?.();
  };

  return (
    <section
      id="stays"
      ref={sectionRef}
      aria-labelledby="recommended-stays-heading"
      className="relative scroll-mt-[84px]"
      style={{
        marginTop: "-17vh",
        paddingInline: "clamp(20px, 9.5vw, 170px)",
        paddingBottom: "88px",
        zIndex: 20,
      }}
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-7 md:mb-9">
        <div>
          <h2
            id="recommended-stays-heading"
            className="font-display text-[var(--ink)] leading-[1.12] tracking-[-0.01em]"
            style={{ fontSize: "clamp(26px, 2.45vw, 36px)" }}
          >
            Recomended Places to Stay
          </h2>
          <p className="mt-1 text-[13px] text-[var(--ink-muted)] tabular-nums">
            Showing {displayList.length} of {properties.length} curated stays
            {activeDestination !== "Bangkok" && !isWorldSelection
              ? ` in ${activeDestination}`
              : ""} · Prices in{" "}
            {currency === "INR" ? "Indian Rupees (₹)" : "US Dollars ($)"}
          </p>
          {isWorldSelection && (
            <div className="mt-2.5 inline-flex flex-wrap items-center gap-2 rounded-full bg-white/78 border border-[var(--orange)]/35 px-3.5 py-1 text-[12px] text-[var(--ink-muted)]">
              <span>
                Destination selected: <strong className="text-[var(--ink)]">{activeDestination}</strong>{" "}
                — showing our flagship Bangkok stays while partner listings expand.
              </span>
              {onResetDestination && (
                <button
                  type="button"
                  onClick={onResetDestination}
                  className="font-semibold text-[var(--ink)] underline underline-offset-2 hover:text-[var(--orange)]"
                >
                  Back to Bangkok
                </button>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setShowFilters((prev) => !prev)}
          aria-expanded={showFilters}
          className="px-6 py-2 rounded-[20px] text-[13.5px] font-medium text-[var(--ink)] transition-colors duration-250 hover:bg-[var(--ink)] hover:text-white whitespace-nowrap shrink-0"
          style={{ border: "1.4px solid var(--ink)" }}
        >
          {showFilters ? "Hide Filters" : "See All"}
        </button>
      </div>

      {/* Interactive Filter & Sort Controls when "See All" is expanded */}
      {showFilters && (
        <div className="popover-drop mb-7 space-y-3 rounded-2xl bg-white/65 backdrop-blur-sm p-4 border border-[var(--ink)]/6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`px-3.5 py-1.5 rounded-full text-[12.5px] font-medium transition-colors whitespace-nowrap ${
                    category === cat
                      ? "bg-[var(--ink)] text-white"
                      : "bg-white/85 text-[var(--ink-muted)] hover:bg-white"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <label htmlFor="stays-sort" className="text-[12.5px] text-[var(--ink-muted)]">
                Sort
              </label>
              <select
                id="stays-sort"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="rounded-xl bg-white border border-[var(--ink)]/12 px-3 py-1.5 text-[12.5px] font-medium text-[var(--ink)] focus:outline-none focus:border-[var(--ink)]"
              >
                <option value="recommended">Recommended</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
                <option value="rating-desc">Top Rated</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--ink)]/8">
            <div className="flex flex-wrap items-center gap-2">
              {priceTiers.map((tier) => (
                <button
                  key={tier.id}
                  type="button"
                  onClick={() => setPriceTier(tier.id)}
                  className={`px-3.5 py-1.5 rounded-full text-[12.5px] font-medium transition-colors whitespace-nowrap ${
                    priceTier === tier.id
                      ? "bg-[var(--orange)] text-white"
                      : "bg-white/75 text-[var(--ink-muted)] hover:bg-white"
                  }`}
                >
                  {tier.label}
                </button>
              ))}
            </div>

            {(category !== "All" || priceTier !== "all" || sortBy !== "recommended" || activeDestination !== "Bangkok") && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="text-[12.5px] font-medium text-[var(--ink-muted)] underline underline-offset-2 hover:text-[var(--ink)]"
              >
                Reset filters
              </button>
            )}
          </div>
        </div>
      )}

      {/* 2 x 4 Responsive Photo Card Grid or Empty State */}
      {displayList.length === 0 ? (
        <div className="rounded-2xl bg-white/70 p-10 text-center border border-[var(--ink)]/8">
          <h3 className="font-display text-[24px] text-[var(--ink)]">
            No stays match these filters
          </h3>
          <p className="mt-2 text-[14px] text-[var(--ink-muted)]">
            Try widening your price range or choosing a different neighborhood.
          </p>
          <button
            type="button"
            onClick={handleResetFilters}
            className="mt-5 px-6 py-2.5 rounded-full bg-[var(--ink)] text-white text-[13.5px] font-medium hover:opacity-90 transition-opacity"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
          style={{ gap: "clamp(14px, 2.2vw, 30px)" }}
        >
          {displayList.map((property, idx) => (
            <StayCard
              key={property.id}
              property={property}
              currency={currency}
              isFavorite={favorites.includes(property.id)}
              onToggleFavorite={onToggleFavorite}
              onOpen={onOpenProperty}
              visible={inView}
              delayMs={(idx % 4) * 90 + Math.floor(idx / 4) * 60}
            />
          ))}
        </div>
      )}
    </section>
  );
}
