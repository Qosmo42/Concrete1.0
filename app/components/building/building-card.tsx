// app/components/building/building-card.tsx
import Link from "next/link";
import { Building2, MapPin, Layers, Home, ChevronLeft } from "lucide-react";

import { BuildingDetailOut } from "@/app/types/building.type";

export function BuildingCard({ building }: { building: BuildingDetailOut }) {
  return (
    <Link
      href={`/dashboard/buildings/${building.id}`}
      className="group block bg-surface rounded-lg border border-ink-200 p-5 hover:border-brand-400 hover:shadow-md transition-all"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="size-10 rounded-lg bg-brand-50 text-brand-700 grid place-items-center shrink-0">
          <Building2 className="size-5" />
        </div>
        <ChevronLeft className="size-4 text-ink-300 group-hover:text-brand-600 transition-colors" />
      </div>

      <h3 className="font-bold text-ink-900 mt-3 line-clamp-1">
        {building.name}
      </h3>

      <p className="text-xs text-ink-500 mt-1 flex items-center gap-1 line-clamp-2">
        <MapPin className="size-3 shrink-0" />
        {building.address}
      </p>

      <div className="flex items-center gap-3 mt-4 pt-3 border-t border-ink-100 text-xs text-ink-600">
        <span className="inline-flex items-center gap-1">
          <Layers className="size-3" />
          {building.total_floors} طبقه
        </span>
        <span className="inline-flex items-center gap-1">
          <Home className="size-3" />
          {building.total_units} واحد
        </span>
      </div>
    </Link>
  );
}