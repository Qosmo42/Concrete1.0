"use client";

import React from "react";
import Link from "next/link";
import { PARTNER_BRANDS } from "@/data/site";

export function PartnerStrip() {
  const repeated = [...PARTNER_BRANDS, ...PARTNER_BRANDS];

  return (
    <section
      id="brands"
      className="border-y border-[var(--border-hairline)] bg-[var(--bg-ice)]/65 py-8"
      aria-label="Authorized hardware partners"
    >
      <div className="mx-auto max-w-[1320px] px-6 lg:px-12">
        <div className="flex flex-col gap-5 md:flex-row md:items-center md:gap-10">
          <p className="shrink-0 text-[11px] tracking-[0.2em] text-[var(--ink-muted)] uppercase">
            Authorized Partners
          </p>

          <div className="relative flex-1 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)]">
            <div className="animate-marquee items-center gap-12 sm:gap-16">
              {repeated.map((brand, idx) => (
                <Link
                  key={`${brand}-${idx}`}
                  href={`/shop?brand=${encodeURIComponent(brand)}`}
                  className="font-display text-xl font-medium tracking-[0.08em] text-[var(--ink-muted)] transition-colors duration-300 hover:text-[var(--ink-navy)] sm:text-2xl"
                >
                  {brand}
                </Link>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
