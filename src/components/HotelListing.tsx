"use client";

import { useState } from "react";
import { Search, SearchX } from "lucide-react";
import HotelCard from "@/components/HotelCard";
import { formatPrice } from "@/lib/format";
import type { Hotel } from "@/types/hotel";

const MAX_PRICE = 20000;

type SortOrder = "recommended" | "price-asc" | "price-desc";

type HotelListingProps = {
  hotels: Hotel[];
  initialDestination: string;
};

export default function HotelListing({ hotels, initialDestination }: HotelListingProps) {
  const [destination, setDestination] = useState(initialDestination);
  const [maxPrice, setMaxPrice] = useState(MAX_PRICE);
  const [minRating, setMinRating] = useState(0);
  const [sortOrder, setSortOrder] = useState<SortOrder>("recommended");

  const query = destination.trim().toLowerCase();

  const visibleHotels = hotels
    .filter(
      (h) =>
        h.location.toLowerCase().includes(query) ||
        h.name.toLowerCase().includes(query)
    )
    .filter((h) => h.pricePerNight <= maxPrice)
    .filter((h) => h.guestRating >= minRating)
    .sort((a, b) => {
      if (sortOrder === "price-asc") return a.pricePerNight - b.pricePerNight;
      if (sortOrder === "price-desc") return b.pricePerNight - a.pricePerNight;
      return 0;
    });

  function resetFilters() {
    setDestination("");
    setMaxPrice(MAX_PRICE);
    setMinRating(0);
    setSortOrder("recommended");
  }

  const controlClass =
    "mt-2 w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm text-ink outline-none focus:border-brand";

  return (
    <div className="mt-8 grid gap-8 lg:grid-cols-[280px_1fr]">
      <aside className="h-fit space-y-6 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200">
        <div>
          <label htmlFor="destination" className="text-sm font-medium text-ink">
            Destination
          </label>
          <div className="mt-2 flex items-center gap-2 rounded-xl border border-stone-200 px-3 py-2 focus-within:border-brand">
            <Search className="h-4 w-4 text-brand" />
            <input
              id="destination"
              type="text"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              placeholder="City or hotel name"
              className="w-full bg-transparent text-sm text-ink outline-none"
            />
          </div>
        </div>

        <div>
          <label htmlFor="price" className="flex justify-between text-sm font-medium text-ink">
            <span>Max price per night</span>
            <span className="text-brand">{formatPrice(maxPrice)}</span>
          </label>
          <input
            id="price"
            type="range"
            min={2000}
            max={MAX_PRICE}
            step={500}
            value={maxPrice}
            onChange={(e) => setMaxPrice(Number(e.target.value))}
            className="mt-3 w-full accent-brand"
          />
        </div>

        <div>
          <label htmlFor="rating" className="text-sm font-medium text-ink">
            Minimum guest rating
          </label>
          <select
            id="rating"
            value={minRating}
            onChange={(e) => setMinRating(Number(e.target.value))}
            className={controlClass}
          >
            <option value={0}>Any</option>
            <option value={8}>8+ Very good</option>
            <option value={9}>9+ Excellent</option>
          </select>
        </div>

        <div>
          <label htmlFor="sort" className="text-sm font-medium text-ink">
            Sort by
          </label>
          <select
            id="sort"
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value as SortOrder)}
            className={controlClass}
          >
            <option value="recommended">Recommended</option>
            <option value="price-asc">Price: low to high</option>
            <option value="price-desc">Price: high to low</option>
          </select>
        </div>
      </aside>

      <section>
        <p className="text-sm text-muted">
          {visibleHotels.length} {visibleHotels.length === 1 ? "hotel" : "hotels"} found
        </p>

        {visibleHotels.length > 0 ? (
          <div className="mt-4 grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
            {visibleHotels.map((hotel) => (
              <HotelCard key={hotel.id} hotel={hotel} />
            ))}
          </div>
        ) : (
          <div className="mt-4 rounded-2xl bg-sand p-10 text-center">
            <SearchX className="mx-auto h-10 w-10 text-brand" />
            <p className="mt-3 font-medium text-ink">No hotels match your filters.</p>
            <button
              onClick={resetFilters}
              className="mt-4 rounded-xl bg-brand px-4 py-2 text-sm font-medium text-white transition hover:bg-brand-dark"
            >
              Reset filters
            </button>
          </div>
        )}
      </section>
    </div>
  );
}