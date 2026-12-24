import React from "react";
import { BrandMedallion } from "@/components/brand-logo";
import { OUTLET_ADDRESS, OUTLET_HOURS } from "@/data/menu";

export function Footer() {
  return (
    <footer className="mt-auto bg-plum text-cream">
      <div className="mx-auto flex max-w-7xl flex-col gap-8 px-4 py-14 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
        <div className="flex items-center gap-4">
          <BrandMedallion size={52} />
          <div>
            <p className="font-display text-lg font-bold tracking-tight lowercase text-cream">
              donat tempo
            </p>
            <p className="mt-1 text-sm text-cream/80">{OUTLET_ADDRESS}</p>
            <p className="mt-0.5 font-mono text-xs text-[#E6CFA9] tabular-nums">
              Buka setiap hari {OUTLET_HOURS}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-7 text-sm text-cream/85">
          <a href="#menu" className="transition-colors hover:text-[#E6CFA9]">
            Menu
          </a>
          <a
            href="#box-builder"
            className="transition-colors hover:text-[#E6CFA9]"
          >
            Susun Box
          </a>
          <a href="#batch" className="transition-colors hover:text-[#E6CFA9]">
            Jadwal Batch
          </a>
          <a href="#outlet" className="transition-colors hover:text-[#E6CFA9]">
            Outlet
          </a>
        </div>
      </div>

      <div className="mx-auto max-w-7xl border-t border-cream/15 px-4 py-6 text-xs text-cream/70 sm:px-6 lg:px-8">
        <p>© 2026 Donat Tempo Cirebon. Dapur brioche artisan.</p>
      </div>
    </footer>
  );
}
