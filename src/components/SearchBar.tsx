"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MapPin, CalendarDays, Users, Search } from "lucide-react";

export default function SearchBar() {
  const router = useRouter();
  const [destination, setDestination] = useState("");
  const [checkIn, setCheckIn] = useState("");
  const [checkOut, setCheckOut] = useState("");
  const [guests, setGuests] = useState(2);
  const [error, setError] = useState("");

  function handleSearch(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (checkIn && checkOut && checkOut <= checkIn) {
      setError("Check-out must be after check-in.");
      return;
    }
    setError("");

    const params = new URLSearchParams();
    if (destination.trim()) params.set("destination", destination.trim());
    if (checkIn) params.set("checkIn", checkIn);
    if (checkOut) params.set("checkOut", checkOut);
    params.set("guests", String(guests));

    router.push(`/hotels?${params.toString()}`);
  }

  const fieldClass =
    "flex items-center gap-3 rounded-xl border border-stone-200 bg-white px-4 py-3 focus-within:border-brand";
  const inputClass = "w-full bg-transparent text-sm text-ink outline-none";

  return (
    <form
      onSubmit={handleSearch}
      className="rounded-2xl bg-white p-4 shadow-lg ring-1 ring-stone-200"
    >
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_auto]">
        <label className={fieldClass}>
          <MapPin className="h-5 w-5 text-brand" />
          <input
            type="text"
            placeholder="Where are you going?"
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            className={inputClass}
          />
        </label>

        <label className={fieldClass}>
          <CalendarDays className="h-5 w-5 text-brand" />
          <input
            type="date"
            value={checkIn}
            onChange={(e) => setCheckIn(e.target.value)}
            className={inputClass}
            aria-label="Check-in date"
          />
        </label>

        <label className={fieldClass}>
          <CalendarDays className="h-5 w-5 text-brand" />
          <input
            type="date"
            value={checkOut}
            onChange={(e) => setCheckOut(e.target.value)}
            className={inputClass}
            aria-label="Check-out date"
          />
        </label>

        <label className={fieldClass}>
          <Users className="h-5 w-5 text-brand" />
          <select
            value={guests}
            onChange={(e) => setGuests(Number(e.target.value))}
            className={inputClass}
          >
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                {n} {n === 1 ? "guest" : "guests"}
              </option>
            ))}
          </select>
        </label>

        <button
          type="submit"
          className="flex items-center justify-center gap-2 rounded-xl bg-brand px-6 py-3 font-medium text-white transition hover:bg-brand-dark"
        >
          <Search className="h-5 w-5" />
          Search
        </button>
      </div>

      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
    </form>
  );
}