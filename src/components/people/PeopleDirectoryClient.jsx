"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Search, ArrowRight, UserCheck } from "lucide-react";

export function PeopleDirectoryClient({
  lawyers,
  practiceAreas,
  initialQuery = "",
  initialPractice = "",
  initialPosition = "",
}) {
  const [query, setQuery] = useState(initialQuery);
  const [selectedPractice, setSelectedPractice] = useState(initialPractice);
  const [selectedPosition, setSelectedPosition] = useState(initialPosition);

  const positions = useMemo(
    () => Array.from(new Set(lawyers.map((l) => l.designation))).sort(),
    [lawyers]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return lawyers.filter((lawyer) => {
      const matchesQuery =
        !q ||
        lawyer.fullName.toLowerCase().includes(q) ||
        lawyer.designation.toLowerCase().includes(q) ||
        lawyer.bio.toLowerCase().includes(q);

      const matchesPractice =
        !selectedPractice ||
        lawyer.practiceAreas.some((pa) => pa.slug === selectedPractice);

      const matchesPosition =
        !selectedPosition || lawyer.designation === selectedPosition;

      return matchesQuery && matchesPractice && matchesPosition;
    });
  }, [lawyers, query, selectedPractice, selectedPosition]);

  return (
    <div>
      {/* Search & Filter Panel */}
      <div className="bg-[#DDFCFC] border border-[#BBEFF2] p-6 sm:p-8">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-5">
            <label htmlFor="people-search" className="block text-xs font-semibold uppercase tracking-wider text-[#001C48] mb-2">
              Search by Name or Keyword
            </label>
            <div className="relative">
              <input
                id="people-search"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search practitioners..."
                className="w-full h-11 pl-4 pr-10 rounded-full bg-white border border-[#BFE6EA] text-sm text-[#001C48] focus:outline-none focus:ring-2 focus:ring-[#00C2D1]"
              />
              <Search className="w-4 h-4 text-[#00C2D1] absolute right-3.5 top-1/2 -translate-y-1/2" />
            </div>
          </div>

          <div className="md:col-span-4">
            <label htmlFor="people-practice" className="block text-xs font-semibold uppercase tracking-wider text-[#001C48] mb-2">
              Practice Area
            </label>
            <select
              id="people-practice"
              value={selectedPractice}
              onChange={(e) => setSelectedPractice(e.target.value)}
              className="w-full h-11 px-3.5 bg-white border border-[#BFE6EA] text-sm text-[#001C48] focus:outline-none focus:ring-2 focus:ring-[#00C2D1]"
            >
              <option value="">All Practice Areas</option>
              {practiceAreas.map((pa) => (
                <option key={pa.id} value={pa.slug}>
                  {pa.name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <label htmlFor="people-position" className="block text-xs font-semibold uppercase tracking-wider text-[#001C48] mb-2">
              Position
            </label>
            <select
              id="people-position"
              value={selectedPosition}
              onChange={(e) => setSelectedPosition(e.target.value)}
              className="w-full h-11 px-3.5 bg-white border border-[#BFE6EA] text-sm text-[#001C48] focus:outline-none focus:ring-2 focus:ring-[#00C2D1]"
            >
              <option value="">All Positions</option>
              {positions.map((pos) => (
                <option key={pos} value={pos}>
                  {pos}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Directory Grid */}
      <div className="mt-12">
        {lawyers.length === 0 ? (
          <div className="border border-[#D7E5EE] bg-[#F7FAFC] p-10 sm:p-14 text-center max-w-2xl mx-auto">
            <div className="w-12 h-12 bg-[#001C48] text-[#9AF4EE] mx-auto flex items-center justify-center">
              <UserCheck className="w-6 h-6" />
            </div>
            <h2 className="mt-5 font-serif text-2xl text-[#001C48]">
              Team Profiles Being Published
            </h2>
            <p className="mt-3 text-sm sm:text-base text-[#4B5B73] leading-relaxed">
              Crescent &amp; Co.&apos;s lawyer profiles are managed directly in the Firm
              Administrator Dashboard. Once profiles and photographs are published,
              they appear here automatically.
            </p>
            <Link
              href="/contact"
              className="mt-6 inline-flex items-center gap-2.5 px-6 py-3 bg-[#9AF4EE] text-[#001C48] text-sm font-semibold hover:bg-[#7CEBE4]"
            >
              <span>Contact Our Chambers</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        ) : filtered.length === 0 ? (
          <div className="border border-[#D7E5EE] p-10 text-center">
            <p className="font-serif text-xl text-[#001C48]">
              No practitioners match your current filter criteria.
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setSelectedPractice("");
                setSelectedPosition("");
              }}
              className="mt-4 px-5 py-2.5 bg-[#9AF4EE] text-[#001C48] text-sm font-semibold cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
            {filtered.map((lawyer) => (
              <Link
                key={lawyer.id}
                href={`/people/${lawyer.slug}`}
                className="group border border-[#D7E5EE] bg-white hover:border-[#00C2D1] transition-all flex flex-col"
              >
                <div className="relative aspect-[4/4.3] bg-[#00337A] overflow-hidden">
                  {lawyer.photoUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={lawyer.photoUrl}
                      alt={lawyer.photoAlt}
                      className="w-full h-full object-cover object-top transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center p-6 text-white bg-gradient-to-br from-[#001C48] to-[#00337A]">
                      <span className="font-serif text-4xl text-[#9AF4EE]">
                        {lawyer.fullName
                          .split(" ")
                          .map((p) => p[0])
                          .slice(0, 2)
                          .join("")}
                      </span>
                      <span className="mt-2 text-[11px] uppercase tracking-[0.2em] text-white/65">
                        Crescent &amp; Co.
                      </span>
                    </div>
                  )}
                </div>

                <div className="p-6 flex-1 flex flex-col justify-between">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#00C2D1]">
                      {lawyer.designation}
                    </p>
                    <h2 className="mt-1.5 font-serif text-2xl text-[#001C48] group-hover:text-[#00337A]">
                      {lawyer.fullName}
                    </h2>
                    {lawyer.practiceAreas.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {lawyer.practiceAreas.slice(0, 3).map((pa) => (
                          <span
                            key={pa.id}
                            className="px-2.5 py-0.5 text-[11px] bg-[#F1FBFB] text-[#00337A] border border-[#CBEFF2]"
                          >
                            {pa.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="mt-5 pt-4 border-t border-[#EDF3F7] flex items-center justify-between text-xs font-semibold text-[#001C48]">
                    <span>View Full Profile</span>
                    <ArrowRight className="w-4 h-4 text-[#00C2D1] transition-transform group-hover:translate-x-1" />
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
