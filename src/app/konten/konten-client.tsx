"use client";

import { useState } from "react";
import { useAuthSession } from "@/app/_hooks/use-membership";
import {
  canAccessContent,
  contentsData,
  getContentCategories,
} from "@/lib/membership";
import { ContentCard } from "@/app/_components/content-card";
import { DemoAccountSwitcher } from "@/app/_components/demo-account-switcher";
import { SearchIcon } from "@/app/_components/icons";
import type { ContentAccess, ContentType } from "@/lib/membership-types";

export function KontenLibraryClient() {
  const session = useAuthSession();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("Semua");
  const [accessFilter, setAccessFilter] = useState<"all" | ContentAccess>(
    "all"
  );
  const [typeFilter, setTypeFilter] = useState<"all" | ContentType>("all");

  const categories = getContentCategories();

  const filtered = contentsData.filter((item) => {
    if (category !== "Semua" && item.category !== category) return false;
    if (accessFilter !== "all" && item.access !== accessFilter) return false;
    if (typeFilter !== "all" && item.type !== typeFilter) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      item.title.toLowerCase().includes(q) ||
      item.excerpt.toLowerCase().includes(q) ||
      item.tags.some((t) => t.toLowerCase().includes(q))
    );
  });

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-12 sm:px-6">
      <div className="grid gap-6 lg:grid-cols-12 lg:items-end">
        <div className="space-y-2 lg:col-span-7">
          <p className="text-xs font-semibold tracking-wider text-primary uppercase">
            Perpustakaan Eksklusif
          </p>
          <h1 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            Playbook, rekaman workshop &amp; template anggota
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
            Materi berlabel Gratis terbuka untuk semua pembaca. Materi Pro
            terbuka penuh untuk Member Pro Bulanan &amp; Tahunan.
          </p>
        </div>
        <div className="lg:col-span-5">
          <DemoAccountSwitcher compact />
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
        <div className="grid gap-3 md:grid-cols-12">
          <div className="relative md:col-span-6">
            <SearchIcon
              width={16}
              height={16}
              className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-foreground"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari playbook, topik, atau tag..."
              aria-label="Cari konten"
              className="w-full rounded-xl border border-input bg-background py-2.5 pr-4 pl-10 text-sm text-foreground placeholder:text-muted-foreground/70"
            />
          </div>

          <div className="md:col-span-3">
            <select
              value={typeFilter}
              onChange={(e) =>
                setTypeFilter(e.target.value as "all" | ContentType)
              }
              aria-label="Filter format materi"
              className="w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-foreground"
            >
              <option value="all">Semua Format</option>
              <option value="article">Artikel / Playbook</option>
              <option value="video">Rekaman Video</option>
              <option value="template">Template Unduhan</option>
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              value={accessFilter}
              onChange={(e) =>
                setAccessFilter(e.target.value as "all" | ContentAccess)
              }
              aria-label="Filter akses materi"
              className="w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-foreground"
            >
              <option value="all">Semua Akses</option>
              <option value="free">Gratis</option>
              <option value="pro">Eksklusif Pro</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {categories.map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-12 text-center">
          <p className="text-sm font-medium text-foreground">
            Tidak ada materi yang cocok dengan filter saat ini.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setCategory("Semua");
              setAccessFilter("all");
              setTypeFilter("all");
            }}
            className="mt-3 rounded-lg border border-border px-4 py-2 text-xs font-semibold text-foreground hover:bg-muted"
          >
            Reset Filter
          </button>
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => (
            <ContentCard
              key={item.id}
              item={item}
              unlocked={canAccessContent(session.tier, item.access)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
