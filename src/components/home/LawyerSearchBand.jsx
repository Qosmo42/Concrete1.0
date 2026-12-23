"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";

export function LawyerSearchBand({
  practiceAreas,
  designations,
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [practice, setPractice] = useState("");
  const [position, setPosition] = useState("");

  function handleSubmit(e) {
    e.preventDefault();
    const params = new URLSearchParams();
    if (name.trim()) params.set("q", name.trim());
    if (practice) params.set("practice", practice);
    if (position) params.set("position", position);
    const qs = params.toString();
    router.push(qs ? `/people?${qs}` : "/people");
  }

  return (
    <section className="bg-[#DDFCFC] py-14 sm:py-16 border-y border-[#BBEFF2]">
      <div className="max-w-7xl mx-auto px-6 xl:px-8">
        <h2 className="font-serif text-3xl sm:text-4xl text-[#001C48] font-medium">
          Find a lawyer
        </h2>

        <form onSubmit={handleSubmit} className="mt-8 space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-end">
            {/* Pill-shaped Name Search matching reference */}
            <div className="lg:col-span-4">
              <label
                htmlFor="home-lawyer-name"
                className="block text-sm font-semibold text-[#001C48] mb-2"
              >
                Search by name
              </label>
              <div className="relative">
                <input
                  id="home-lawyer-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Search by name"
                  className="w-full h-12 pl-5 pr-12 rounded-full bg-white border border-[#BFE6EA] text-sm text-[#001C48] placeholder:text-[#738296] focus:outline-none focus:ring-2 focus:ring-[#00C2D1]"
                />
                <button
                  type="submit"
                  aria-label="Search lawyers by name"
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1 text-[#00C2D1] hover:text-[#001C48] cursor-pointer"
                >
                  <Search className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="hidden lg:flex lg:col-span-1 justify-center pb-3">
              <div className="w-px h-10 bg-[#9FD9DF]" />
            </div>

            {/* Practice Area & Position Dropdowns */}
            <div className="lg:col-span-7">
              <p className="text-sm font-semibold text-[#001C48] mb-2">
                Or search by practice area and position
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-5">
                  <select
                    aria-label="Filter by Practice Group"
                    value={practice}
                    onChange={(e) => setPractice(e.target.value)}
                    className="w-full h-12 px-4 bg-white border border-[#BFE6EA] text-sm text-[#001C48] focus:outline-none focus:ring-2 focus:ring-[#00C2D1]"
                  >
                    <option value="">All Practice Areas</option>
                    {practiceAreas.map((area) => (
                      <option key={area.id} value={area.slug}>
                        {area.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-4">
                  <select
                    aria-label="Filter by Position"
                    value={position}
                    onChange={(e) => setPosition(e.target.value)}
                    className="w-full h-12 px-4 bg-white border border-[#BFE6EA] text-sm text-[#001C48] focus:outline-none focus:ring-2 focus:ring-[#00C2D1]"
                  >
                    <option value="">All Positions</option>
                    {designations.map((role) => (
                      <option key={role} value={role}>
                        {role}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <button
                    type="submit"
                    className="w-full h-12 px-5 bg-[#001C48] text-white text-sm font-semibold inline-flex items-center justify-center gap-2.5 hover:bg-[#00337A] transition-colors cursor-pointer"
                  >
                    <span>Search</span>
                    <Search className="w-4 h-4 text-[#18D2D8]" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </form>
      </div>
    </section>
  );
}
