import { useEffect, useRef, useState } from "react";
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Minus,
  Plus,
  Search,
  Send,
  Users,
  X,
} from "lucide-react";
import { DESTINATIONS } from "../data/properties";
import {
  WORLD_COUNTRIES,
  WORLD_REGIONS,
  countryFlagEmoji,
  filterWorldCountries,
  type WorldRegion,
} from "../data/worldCountries";
import {
  buildMonthGrid,
  formatGuestsLabel,
  formatMonthYear,
  formatShortDate,
  isBeforeDay,
  isBetweenDates,
  isSameDay,
  startOfDay,
} from "../utils/booking";

export type SearchFieldKey = "location" | "checkin" | "checkout" | "visitors";

interface SearchBarProps {
  destination: string;
  onDestinationChange: (dest: string) => void;
  checkIn: Date | null;
  checkOut: Date | null;
  onDatesChange: (checkIn: Date | null, checkOut: Date | null) => void;
  adults: number;
  childrenCount: number;
  onGuestsChange: (adults: number, children: number) => void;
  onSubmitSearch: () => void;
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default function SearchBar({
  destination,
  onDestinationChange,
  checkIn,
  checkOut,
  onDatesChange,
  adults,
  childrenCount,
  onGuestsChange,
  onSubmitSearch,
}: SearchBarProps) {
  // "Check in" starts raised per specification
  const [activeField, setActiveField] = useState<SearchFieldKey>("checkin");
  const [hoveredField, setHoveredField] = useState<SearchFieldKey | null>(null);
  const [openPopover, setOpenPopover] = useState<"location" | "calendar" | "visitors" | null>(
    null
  );

  // Default calendar month to December 2026
  const [calYear, setCalYear] = useState(2026);
  const [calMonth, setCalMonth] = useState(11); // 0-indexed: 11 = December

  // Location search state
  const [locQuery, setLocQuery] = useState("");
  const [locRegion, setLocRegion] = useState<"All" | WorldRegion>("All");

  const containerRef = useRef<HTMLDivElement>(null);

  const filteredCountries = filterWorldCountries(WORLD_COUNTRIES, locQuery, locRegion);
  const showBangkokQuickPicks = locQuery.trim().length === 0 && locRegion === "All";

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpenPopover(null);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const cells = buildMonthGrid(calYear, calMonth);
  const minDate = startOfDay(new Date(2026, 11, 1));

  const handleDayClick = (date: Date) => {
    const picked = startOfDay(date);
    // If no check-in yet, or both already picked, or clicked before check-in -> start new range
    if (!checkIn || (checkIn && checkOut) || isBeforeDay(picked, checkIn)) {
      onDatesChange(picked, null);
      setActiveField("checkout");
      return;
    }
    if (isSameDay(picked, checkIn)) {
      return;
    }
    // Second click sets check-out and auto-opens Visitors popover
    onDatesChange(checkIn, picked);
    setActiveField("visitors");
    setOpenPopover("visitors");
  };

  const handlePrevMonth = () => {
    if (calMonth === 0) {
      setCalMonth(11);
      setCalYear((y) => y - 1);
    } else {
      setCalMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (calMonth === 11) {
      setCalMonth(0);
      setCalYear((y) => y + 1);
    } else {
      setCalMonth((m) => m + 1);
    }
  };

  const isRaised = (key: SearchFieldKey) => {
    if (hoveredField) return hoveredField === key;
    if (openPopover === "location" && key === "location") return true;
    if (openPopover === "visitors" && key === "visitors") return true;
    return activeField === key;
  };

  const fieldClasses = (key: SearchFieldKey, extraClass = "") =>
    `relative flex flex-col justify-center text-left h-[62px] md:h-[72px] px-4 md:px-5 rounded-[14px] transition-all duration-200 ${extraClass} ${
      isRaised(key) ? "bg-white" : "bg-transparent hover:bg-white/60"
    }`;

  const raisedShadow = (key: SearchFieldKey) =>
    isRaised(key) ? { boxShadow: "0 8px 24px rgba(120, 80, 70, 0.14)" } : undefined;

  return (
    <div
      ref={containerRef}
      className="search-intro pointer-events-auto absolute left-1/2"
      style={{
        bottom: "calc(20vh + 2px)",
        width: "min(900px, calc(100% - 40px))",
        zIndex: 30,
      }}
    >
      <div
        className="w-full rounded-[26px] md:h-[90px] px-3 py-2.5 md:px-3.5 md:py-0 grid grid-cols-2 md:grid-cols-[1.35fr_1fr_1fr_1fr_auto] items-center gap-1.5 md:gap-2"
        style={{
          backgroundColor: "rgba(255, 255, 255, 0.93)",
          backdropFilter: "blur(12px)",
          boxShadow: "0 18px 60px rgba(120, 70, 60, 0.16)",
        }}
      >
        {/* 1. Location */}
        <button
          type="button"
          onMouseEnter={() => setHoveredField("location")}
          onMouseLeave={() => setHoveredField(null)}
          onClick={() => {
            setActiveField("location");
            setOpenPopover((p) => (p === "location" ? null : "location"));
          }}
          aria-expanded={openPopover === "location"}
          className={fieldClasses("location")}
          style={raisedShadow("location")}
        >
          <span className="flex items-center gap-1.5 text-[16px] md:text-[21px] font-medium text-[var(--ink)] leading-tight whitespace-nowrap truncate">
            <MapPin size={16} strokeWidth={1.6} className="shrink-0 text-[var(--ink)]" />
            <span className="truncate">{destination}</span>
          </span>
          <span className="pl-[22px] text-[12px] md:text-[13px] text-[var(--ink-light)] truncate">
            Choose the destination
          </span>
        </button>

        {/* 2. Check in */}
        <button
          type="button"
          onMouseEnter={() => setHoveredField("checkin")}
          onMouseLeave={() => setHoveredField(null)}
          onClick={() => {
            setActiveField("checkin");
            setOpenPopover((p) => (p === "calendar" && activeField === "checkin" ? null : "calendar"));
          }}
          aria-expanded={openPopover === "calendar"}
          className={fieldClasses("checkin")}
          style={raisedShadow("checkin")}
        >
          <span className="flex items-center gap-1.5 text-[16px] md:text-[21px] font-medium text-[var(--ink)] leading-tight whitespace-nowrap">
            <Calendar size={16} strokeWidth={1.6} className="shrink-0 text-[var(--ink)]" />
            <span>Check in</span>
          </span>
          <span
            className={`pl-[22px] text-[12px] md:text-[13px] tabular-nums truncate ${
              checkIn ? "text-[var(--ink-muted)] font-medium" : "text-[var(--ink-light)]"
            }`}
          >
            {formatShortDate(checkIn, "Add date")}
          </span>
        </button>

        {/* 3. Check out */}
        <button
          type="button"
          onMouseEnter={() => setHoveredField("checkout")}
          onMouseLeave={() => setHoveredField(null)}
          onClick={() => {
            setActiveField("checkout");
            setOpenPopover((p) => (p === "calendar" && activeField === "checkout" ? null : "calendar"));
          }}
          aria-expanded={openPopover === "calendar"}
          className={fieldClasses("checkout")}
          style={raisedShadow("checkout")}
        >
          <span className="flex items-center gap-1.5 text-[16px] md:text-[21px] font-medium text-[var(--ink)] leading-tight whitespace-nowrap">
            <Calendar size={16} strokeWidth={1.6} className="shrink-0 text-[var(--ink)]" />
            <span>Check out</span>
          </span>
          <span
            className={`pl-[22px] text-[12px] md:text-[13px] tabular-nums truncate ${
              checkOut ? "text-[var(--ink-muted)] font-medium" : "text-[var(--ink-light)]"
            }`}
          >
            {formatShortDate(checkOut, "Add date")}
          </span>
        </button>

        {/* 4. Visitors */}
        <button
          type="button"
          onMouseEnter={() => setHoveredField("visitors")}
          onMouseLeave={() => setHoveredField(null)}
          onClick={() => {
            setActiveField("visitors");
            setOpenPopover((p) => (p === "visitors" ? null : "visitors"));
          }}
          aria-expanded={openPopover === "visitors"}
          className={fieldClasses("visitors")}
          style={raisedShadow("visitors")}
        >
          <span className="flex items-center gap-1.5 text-[16px] md:text-[21px] font-medium text-[var(--ink)] leading-tight whitespace-nowrap">
            <Users size={16} strokeWidth={1.6} className="shrink-0 text-[var(--ink)]" />
            <span>Visitors</span>
          </span>
          <span
            className={`pl-[22px] text-[12px] md:text-[13px] tabular-nums truncate ${
              adults + childrenCount > 0
                ? "text-[var(--ink-muted)] font-medium"
                : "text-[var(--ink-light)]"
            }`}
          >
            {formatGuestsLabel(adults, childrenCount)}
          </span>
        </button>

        {/* 5. Send Button */}
        <div className="col-span-2 md:col-span-1 flex justify-end md:justify-center md:pr-2">
          <button
            type="button"
            onClick={() => {
              setOpenPopover(null);
              onSubmitSearch();
            }}
            aria-label="Search Bangkok stays"
            className="w-full md:w-[40px] h-[40px] rounded-[11px] bg-[var(--ink)] text-white flex items-center justify-center gap-2 transition-transform duration-200 hover:scale-[1.1] hover:-rotate-[8deg]"
          >
            <Send size={17} strokeWidth={1.75} />
            <span className="md:hidden text-[14px] font-medium">Search stays</span>
          </button>
        </div>
      </div>

      {/* Location Popover — opens upward in clear sky space */}
      {openPopover === "location" && (
        <div
          role="dialog"
          aria-label="Choose destination"
          className="popover-rise absolute left-0 bottom-full mb-3 w-[min(360px,100%)] bg-white rounded-[18px] p-3 text-[var(--ink)] flex flex-col max-h-[370px]"
          style={{ boxShadow: "0 22px 60px rgba(90, 50, 40, 0.22)" }}
        >
          {/* Search input */}
          <div className="relative mb-2">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-light)] pointer-events-none"
            />
            <input
              type="text"
              role="searchbox"
              value={locQuery}
              onChange={(e) => setLocQuery(e.target.value)}
              placeholder="Search 195 countries or places..."
              aria-label="Search destination country or place"
              className="w-full pl-8 pr-8 py-2 rounded-xl bg-[#f4f2f2] text-[13px] text-[var(--ink)] placeholder:text-[var(--ink-light)] border border-transparent outline-none focus:outline-none focus:border-[var(--ink)]/35 focus:ring-0"
            />
            {locQuery && (
              <button
                type="button"
                aria-label="Clear destination search"
                onClick={() => setLocQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--ink-light)] hover:text-[var(--ink)]"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {/* Compact region filter tabs */}
          <div className="flex items-center gap-1 overflow-x-auto pb-2 mb-1.5 border-b border-[var(--ink)]/8">
            {WORLD_REGIONS.map((reg) => (
              <button
                key={reg}
                type="button"
                onClick={() => setLocRegion(reg)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                  locRegion === reg
                    ? "bg-[var(--ink)] text-white"
                    : "bg-[#f6eee9] text-[var(--ink-muted)] hover:bg-[#fbe7da]"
                }`}
              >
                {reg}
              </button>
            ))}
          </div>

          <div className="overflow-y-auto space-y-0.5 pr-1">
            {showBangkokQuickPicks && (
              <>
                <p className="px-2.5 pt-1 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-light)]">
                  Featured Bangkok Areas
                </p>
                {DESTINATIONS.map((item) => (
                  <button
                    key={item.name}
                    type="button"
                    onClick={() => {
                      onDestinationChange(item.name);
                      setActiveField("checkin");
                      setOpenPopover("calendar");
                    }}
                    className={`w-full text-left px-3 py-2 rounded-xl transition-colors flex items-center gap-2.5 ${
                      destination === item.name ? "bg-[#fbe7da]" : "hover:bg-[#fdf0e7]"
                    }`}
                  >
                    <span className="w-7 h-7 rounded-lg bg-[#f7d9c6]/60 flex items-center justify-center shrink-0">
                      <MapPin size={13} className="text-[var(--ink)]" />
                    </span>
                    <span className="flex flex-col min-w-0">
                      <span className="text-[13.5px] font-semibold leading-tight truncate">
                        {item.name}
                      </span>
                      <span className="text-[11.5px] text-[var(--ink-light)] truncate">
                        {item.sub}
                      </span>
                    </span>
                  </button>
                ))}
                <p className="px-2.5 pt-2.5 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-light)]">
                  All Countries Worldwide ({WORLD_COUNTRIES.length})
                </p>
              </>
            )}

            {filteredCountries.length === 0 ? (
              <p className="px-3 py-6 text-center text-[12.5px] text-[var(--ink-light)]">
                No matching countries or places found.
              </p>
            ) : (
              filteredCountries.slice(0, showBangkokQuickPicks ? 24 : 60).map((country) => (
                <button
                  key={country.code}
                  type="button"
                  onClick={() => {
                    onDestinationChange(country.name);
                    setActiveField("checkin");
                    setOpenPopover("calendar");
                  }}
                  className={`w-full text-left px-3 py-2 rounded-xl transition-colors flex items-center gap-2.5 ${
                    destination === country.name ? "bg-[#fbe7da]" : "hover:bg-[#fdf0e7]"
                  }`}
                >
                  <span
                    className="w-7 h-7 rounded-lg bg-[#fdf0e7] flex items-center justify-center shrink-0 text-[16px]"
                    aria-hidden="true"
                  >
                    {countryFlagEmoji(country.code)}
                  </span>
                  <span className="flex flex-col min-w-0 flex-1">
                    <span className="text-[13.5px] font-semibold leading-tight truncate">
                      {country.name}
                    </span>
                    <span className="text-[11.5px] text-[var(--ink-light)] truncate">
                      {country.capital} · {country.places.slice(0, 2).join(", ")}
                    </span>
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {/* Calendar Date-Range Popover — sits cleanly in open space above the search bar */}
      {openPopover === "calendar" && (
        <div
          role="dialog"
          aria-label="Select check-in and check-out dates"
          className="popover-rise absolute left-1/2 -translate-x-1/2 md:left-0 md:translate-x-0 bottom-full mb-3 bg-white rounded-[18px] p-4 text-[var(--ink)] w-[min(328px,100%)]"
          style={{ boxShadow: "0 22px 60px rgba(90, 50, 40, 0.24)" }}
        >
          <div className="flex items-center justify-between mb-3">
            <button
              type="button"
              aria-label="Previous month"
              onClick={handlePrevMonth}
              className="w-8 h-8 rounded-full hover:bg-[#fbe7da] flex items-center justify-center transition-colors"
            >
              <ChevronLeft size={16} />
            </button>
            <h3 className="text-[15px] font-semibold">{formatMonthYear(calYear, calMonth)}</h3>
            <button
              type="button"
              aria-label="Next month"
              onClick={handleNextMonth}
              className="w-8 h-8 rounded-full hover:bg-[#fbe7da] flex items-center justify-center transition-colors"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <div className="grid grid-cols-7 mb-1">
            {WEEKDAYS.map((wd) => (
              <div
                key={wd}
                className="text-center text-[11px] font-medium text-[var(--ink-light)] h-[22px] flex items-center justify-center"
              >
                {wd}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-y-0.5">
            {cells.map((cell, idx) => {
              const isStart = isSameDay(cell.date, checkIn);
              const isEnd = isSameDay(cell.date, checkOut);
              const inRange = isBetweenDates(cell.date, checkIn, checkOut);
              const disabledBeforeCheckIn =
                checkIn && !checkOut && isBeforeDay(cell.date, checkIn);
              const isPast = isBeforeDay(cell.date, minDate);
              const disabled = Boolean(!cell.inCurrentMonth || isPast || disabledBeforeCheckIn);

              return (
                <div
                  key={idx}
                  className={`flex items-center justify-center h-[32px] ${
                    inRange ? "bg-[#fbe7da]" : ""
                  } ${isStart && checkOut ? "bg-gradient-to-r from-transparent via-transparent to-[#fbe7da]" : ""} ${
                    isEnd && checkIn ? "bg-gradient-to-l from-transparent via-transparent to-[#fbe7da]" : ""
                  }`}
                >
                  <button
                    type="button"
                    disabled={disabled}
                    aria-label={cell.date.toDateString()}
                    aria-pressed={isStart || isEnd}
                    onClick={() => handleDayClick(cell.date)}
                    className={`w-[32px] h-[32px] rounded-[9px] text-[13px] font-medium tabular-nums transition-colors ${
                      isStart || isEnd
                        ? "bg-[var(--ink)] text-white"
                        : disabled
                          ? "text-[var(--ink-light)]/40"
                          : "text-[var(--ink)] hover:bg-[#f7d9c6]"
                    }`}
                  >
                    {cell.day}
                  </button>
                </div>
              );
            })}
          </div>

          <div className="mt-3 pt-2.5 border-t border-[var(--ink)]/8 flex items-center justify-between text-[12px]">
            <button
              type="button"
              onClick={() => onDatesChange(null, null)}
              className="text-[var(--ink-muted)] hover:text-[var(--ink)] font-medium transition-colors"
            >
              Clear dates
            </button>
            <button
              type="button"
              onClick={() => setOpenPopover(null)}
              className="px-3.5 py-1 rounded-full bg-[var(--ink)] text-white font-medium hover:opacity-90 transition-opacity"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* Visitors Popover — opens upward in clear space */}
      {openPopover === "visitors" && (
        <div
          role="dialog"
          aria-label="Select number of guests"
          className="popover-rise absolute right-0 md:right-[52px] bottom-full mb-3 w-[min(290px,100%)] bg-white rounded-[18px] p-5 text-[var(--ink)]"
          style={{ boxShadow: "0 22px 60px rgba(90, 50, 40, 0.22)" }}
        >
          <div className="flex items-center justify-between pb-4 border-b border-[var(--ink)]/10">
            <div>
              <p className="text-[14.5px] font-semibold">Adults</p>
              <p className="text-[12px] text-[var(--ink-light)]">Ages 13 or above</p>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-label="Decrease adults"
                disabled={adults <= 0}
                onClick={() => onGuestsChange(Math.max(0, adults - 1), childrenCount)}
                className="w-8 h-8 rounded-full border border-[var(--ink)]/25 flex items-center justify-center disabled:opacity-30 hover:border-[var(--ink)] transition-colors"
              >
                <Minus size={14} />
              </button>
              <span className="w-5 text-center text-[14.5px] font-medium tabular-nums">
                {adults}
              </span>
              <button
                type="button"
                aria-label="Increase adults"
                onClick={() => onGuestsChange(Math.min(12, adults + 1), childrenCount)}
                className="w-8 h-8 rounded-full border border-[var(--ink)]/25 flex items-center justify-center hover:border-[var(--ink)] transition-colors"
              >
                <Plus size={14} />
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between pt-4">
            <div>
              <p className="text-[14.5px] font-semibold">Children</p>
              <p className="text-[12px] text-[var(--ink-light)]">Ages 2–12</p>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-label="Decrease children"
                disabled={childrenCount <= 0}
                onClick={() => onGuestsChange(adults, Math.max(0, childrenCount - 1))}
                className="w-8 h-8 rounded-full border border-[var(--ink)]/25 flex items-center justify-center disabled:opacity-30 hover:border-[var(--ink)] transition-colors"
              >
                <Minus size={14} />
              </button>
              <span className="w-5 text-center text-[14.5px] font-medium tabular-nums">
                {childrenCount}
              </span>
              <button
                type="button"
                aria-label="Increase children"
                onClick={() => onGuestsChange(adults, Math.min(8, childrenCount + 1))}
                className="w-8 h-8 rounded-full border border-[var(--ink)]/25 flex items-center justify-center hover:border-[var(--ink)] transition-colors"
              >
                <Plus size={14} />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
