import { useMemo, useState } from "react";
import { Compass, Globe, Search, X } from "lucide-react";
import {
  WORLD_COUNTRIES,
  WORLD_REGIONS,
  countryFlagEmoji,
  filterWorldCountries,
  type WorldRegion,
} from "../data/worldCountries";

interface WorldDestinationsSectionProps {
  activeDestination: string;
  onSelectDestination: (destinationName: string) => void;
}

const DEFAULT_VISIBLE = 24;

export default function WorldDestinationsSection({
  activeDestination,
  onSelectDestination,
}: WorldDestinationsSectionProps) {
  const [query, setQuery] = useState("");
  const [region, setRegion] = useState<"All" | WorldRegion>("All");
  const [showAll, setShowAll] = useState(false);

  const regionCounts = useMemo(() => {
    const counts: Record<string, number> = { All: WORLD_COUNTRIES.length };
    for (const c of WORLD_COUNTRIES) {
      counts[c.region] = (counts[c.region] ?? 0) + 1;
    }
    return counts;
  }, []);

  const filtered = useMemo(
    () => filterWorldCountries(WORLD_COUNTRIES, query, region),
    [query, region]
  );

  const isFiltered = query.trim().length > 0 || region !== "All";
  const visibleCountries =
    isFiltered || showAll ? filtered : filtered.slice(0, DEFAULT_VISIBLE);

  return (
    <section
      id="world-destinations"
      aria-labelledby="world-destinations-heading"
      className="relative scroll-mt-[84px]"
      style={{
        paddingInline: "clamp(20px, 9.5vw, 170px)",
        paddingTop: "24px",
        paddingBottom: "96px",
        zIndex: 20,
      }}
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4 mb-7">
        <div>
          <div className="inline-flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-muted)] mb-2">
            <Globe size={14} strokeWidth={1.7} />
            <span>Global Atlas</span>
          </div>
          <h2
            id="world-destinations-heading"
            className="font-display text-[var(--ink)] leading-[1.12] tracking-[-0.01em]"
            style={{ fontSize: "clamp(26px, 2.45vw, 36px)" }}
          >
            Explore All Countries &amp; Places Worldwide
          </h2>
          <p className="mt-1.5 text-[13.5px] text-[var(--ink-muted)] tabular-nums">
            {filtered.length} of {WORLD_COUNTRIES.length} countries · Browse capitals &amp; iconic
            places across 6 continents
          </p>
        </div>

        {/* Search Input */}
        <div className="relative w-full sm:w-[300px]">
          <Search
            size={15}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--ink-light)] pointer-events-none"
          />
          <input
            type="text"
            role="searchbox"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search country, capital, or landmark..."
            aria-label="Search world countries and places"
            className="w-full pl-10 pr-9 py-2.5 rounded-full bg-white/88 border border-[var(--ink)]/12 text-[13.5px] text-[var(--ink)] placeholder:text-[var(--ink-light)] outline-none focus:outline-none focus:border-[var(--ink)] shadow-sm"
          />
          {query && (
            <button
              type="button"
              aria-label="Clear country search"
              onClick={() => setQuery("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--ink-light)] hover:text-[var(--ink)]"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Continent Filter Pills */}
      <div className="flex flex-wrap items-center gap-2 mb-7">
        {WORLD_REGIONS.map((reg) => {
          const active = region === reg;
          return (
            <button
              key={reg}
              type="button"
              onClick={() => setRegion(reg)}
              aria-pressed={active}
              className={`px-4 py-1.5 rounded-full text-[12.5px] font-medium transition-colors whitespace-nowrap tabular-nums ${
                active
                  ? "bg-[var(--ink)] text-white"
                  : "bg-white/75 text-[var(--ink-muted)] hover:bg-white border border-[var(--ink)]/6"
              }`}
            >
              {reg} ({regionCounts[reg] ?? 0})
            </button>
          );
        })}
      </div>

      {/* Country Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-white/75 p-10 text-center border border-[var(--ink)]/8">
          <Compass size={28} strokeWidth={1.4} className="mx-auto text-[var(--ink-light)] mb-2" />
          <h3 className="font-display text-[22px] text-[var(--ink)]">No destinations found</h3>
          <p className="mt-1.5 text-[13.5px] text-[var(--ink-muted)]">
            No country or landmark matched &ldquo;{query}&rdquo; in {region}.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setRegion("All");
            }}
            className="mt-4 px-5 py-2 rounded-full bg-[var(--ink)] text-white text-[13px] font-medium hover:opacity-90 transition-opacity"
          >
            Reset search
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {visibleCountries.map((country) => {
              const isSelected =
                activeDestination.toLowerCase() === country.name.toLowerCase();
              return (
                <button
                  key={country.code}
                  type="button"
                  onClick={() => onSelectDestination(country.name)}
                  aria-label={`Select ${country.name} as destination`}
                  className={`text-left rounded-[16px] p-4 transition-all duration-200 border flex flex-col justify-between gap-2.5 group ${
                    isSelected
                      ? "bg-white border-[var(--orange)] shadow-md"
                      : "bg-white/78 border-[var(--ink)]/6 hover:bg-white hover:-translate-y-0.5 hover:shadow-md"
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[20px] leading-none shrink-0" aria-hidden="true">
                          {countryFlagEmoji(country.code)}
                        </span>
                        <h3 className="text-[15px] font-semibold text-[var(--ink)] truncate">
                          {country.name}
                        </h3>
                      </div>
                      <span className="text-[11px] font-medium text-[var(--ink-light)] shrink-0">
                        {country.region}
                      </span>
                    </div>
                    <p className="mt-1 text-[12px] text-[var(--ink-muted)] truncate">
                      Capital: <span className="font-medium text-[var(--ink)]">{country.capital}</span>
                    </p>
                  </div>

                  <p className="text-[12px] text-[var(--ink-light)] leading-snug line-clamp-2">
                    {country.places.slice(0, 3).join(" · ")}
                  </p>
                </button>
              );
            })}
          </div>

          {!isFiltered && filtered.length > DEFAULT_VISIBLE && (
            <div className="mt-8 flex justify-center">
              <button
                type="button"
                onClick={() => setShowAll((prev) => !prev)}
                className="px-7 py-2.5 rounded-full text-[13.5px] font-medium text-[var(--ink)] hover:bg-[var(--ink)] hover:text-white transition-colors"
                style={{ border: "1.4px solid var(--ink)" }}
              >
                {showAll
                  ? "Show Featured 24 Countries"
                  : `Show All ${WORLD_COUNTRIES.length} Countries`}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
