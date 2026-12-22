"use client";

import React, { useEffect, useState } from "react";
import { Check, Plus, Search, Store, X } from "lucide-react";
import {
  CAMPUS_RESTAURANTS,
  CatalogCategory,
  CatalogItem,
  FULL_CATALOG,
} from "@/lib/catalog";
import { McpTraceDTO } from "@/lib/types";

interface CatalogBrowserSheetProps {
  open: boolean;
  onClose: () => void;
  existingTitles: string[];
  onAddItem: (item: CatalogItem) => Promise<void>;
  onTracesLogged?: (traces: McpTraceDTO[]) => void;
}

const CATEGORIES: CatalogCategory[] = [
  "EatRight Meals",
  "Fruits & Hydration",
  "Study Fuel & Snacks",
  "Dineout Passes",
];

export default function CatalogBrowserSheet({
  open,
  onClose,
  existingTitles,
  onAddItem,
  onTracesLogged,
}: CatalogBrowserSheetProps) {
  const [activeCategory, setActiveCategory] = useState<CatalogCategory>("EatRight Meals");
  const [selectedPartner, setSelectedPartner] = useState<string>("ALL");
  const [catalog, setCatalog] = useState<CatalogItem[]>(FULL_CATALOG);
  const [search, setSearch] = useState("");
  const [modeLabel, setModeLabel] = useState<"LIVE_MCP" | "SANDBOX_FALLBACK">("SANDBOX_FALLBACK");
  const [addingId, setAddingId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    fetch("/api/mcp?action=browseCatalog")
      .then((r) => r.json())
      .then((data) => {
        if (!active || !data.ok) return;
        if (Array.isArray(data.catalog) && data.catalog.length > 0) {
          setCatalog(data.catalog);
        }
        if (data.mode) setModeLabel(data.mode);
        if (data.traces && onTracesLogged) onTracesLogged(data.traces);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, onTracesLogged]);

  if (!open) return null;

  const normalizedTitles = new Set(existingTitles.map((t) => t.toLowerCase()));
  const filtered = catalog.filter((item) => {
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        item.title.toLowerCase().includes(q) ||
        item.restaurantOrStore.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q)
      );
    }
    if (selectedPartner !== "ALL") {
      return item.restaurantOrStore === selectedPartner;
    }
    return item.category === activeCategory;
  });

  return (
    <div className="absolute inset-0 z-40 bg-swiggy-charcoal/70 backdrop-blur-[2px] flex flex-col justify-end p-2">
      <div className="bg-white rounded-3xl shadow-2xl border border-gray-200 flex flex-col max-h-[88%] overflow-hidden animate-pop">
        {/* Header */}
        <div className="px-4 py-3 bg-swiggy-charcoal text-white flex items-center justify-between shrink-0">
          <div>
            <div className="font-display font-bold text-xs">
              Verified Campus Restaurants &amp; Instamart ({catalog.length})
            </div>
            <div className="text-[10px] text-gray-300">
              {modeLabel === "LIVE_MCP"
                ? "Live via Swiggy Food + Instamart MCP"
                : "FSSAI Verified • EatRight + Instamart Pod #14"}
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close catalog"
            className="p-1 rounded-lg hover:bg-white/10 text-gray-300 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search + Restaurant Picker + Category Tabs */}
        <div className="p-3 bg-slate-50 border-b border-gray-200 space-y-2 shrink-0">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search restaurant, dish, or grocery item..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white border border-gray-200 text-xs text-swiggy-charcoal focus:outline-none focus:border-swiggy-orange"
            />
          </div>

          {!search.trim() && (
            <>
              {/* Filter by Restaurant / Dark Store */}
              <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                <button
                  onClick={() => setSelectedPartner("ALL")}
                  className={`shrink-0 px-2.5 py-1 rounded-lg text-[10px] font-bold border transition ${
                    selectedPartner === "ALL"
                      ? "bg-swiggy-charcoal text-white border-swiggy-charcoal"
                      : "bg-white text-gray-600 border-gray-200 hover:border-gray-300"
                  }`}
                >
                  All Kitchens
                </button>
                {CAMPUS_RESTAURANTS.map((rest) => (
                  <button
                    key={rest.id}
                    onClick={() => setSelectedPartner(rest.name)}
                    className={`shrink-0 px-2.5 py-1 rounded-lg text-[10px] font-bold border transition flex items-center gap-1 ${
                      selectedPartner === rest.name
                        ? "bg-swiggy-emerald text-white border-swiggy-emerald"
                        : "bg-white text-gray-700 border-gray-200 hover:border-swiggy-emerald/50"
                    }`}
                  >
                    <Store className="w-2.5 h-2.5" />
                    <span>{rest.name.split("•")[0].trim()}</span>
                    <span className="opacity-80">({rest.rating})</span>
                  </button>
                ))}
              </div>

              {/* Category Tabs (shown when All Kitchens is active) */}
              {selectedPartner === "ALL" && (
                <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                  {CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      onClick={() => setActiveCategory(cat)}
                      className={`shrink-0 px-2.5 py-1 rounded-full text-[10px] font-bold transition ${
                        activeCategory === cat
                          ? "bg-swiggy-orange text-white"
                          : "bg-white border border-gray-200 text-swiggy-charcoal hover:border-swiggy-orange/50"
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {/* Items List */}
        <div className="flex-1 overflow-y-auto phone-scroll p-3 space-y-2 bg-white">
          {filtered.map((item) => {
            const isAdded = normalizedTitles.has(item.title.toLowerCase());
            return (
              <div
                key={item.id}
                className="rounded-2xl p-2.5 border border-gray-200 flex items-center gap-2.5 hover:border-swiggy-orange/40 transition"
              >
                <div className="w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center text-lg shrink-0">
                  {item.icon}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-display font-bold text-xs text-swiggy-charcoal truncate">
                    {item.title}
                  </div>
                  <div className="text-[10px] font-semibold text-swiggy-emerald truncate">
                    🏪 {item.restaurantOrStore} • {item.restaurantMeta}
                  </div>
                  <div className="text-[10px] text-swiggy-muted truncate">
                    {item.subtitle} • {item.proteinGrams}g protein • {item.calories} kcal
                  </div>
                  <div className="text-[11px] font-extrabold text-swiggy-charcoal mt-0.5">
                    ₹{item.price}
                  </div>
                </div>
                <button
                  onClick={async () => {
                    if (isAdded || addingId) return;
                    setAddingId(item.id);
                    await onAddItem(item).finally(() => setAddingId(null));
                  }}
                  disabled={isAdded || addingId === item.id}
                  className={`shrink-0 px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1 transition ${
                    isAdded
                      ? "bg-swiggy-emeraldLight text-swiggy-emerald"
                      : "bg-swiggy-orange text-white hover:bg-swiggy-orangeDark"
                  }`}
                >
                  {isAdded ? (
                    <>
                      <Check className="w-3 h-3" />
                      <span>Added</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-3 h-3" />
                      <span>Add</span>
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
