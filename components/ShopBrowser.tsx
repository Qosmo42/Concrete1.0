"use client";

import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { categories, products, type Category } from "@/data/products";
import ProductCard from "./ProductCard";
import Reveal from "./Reveal";

type SortKey = "featured" | "price-asc" | "price-desc" | "name";

export default function ShopBrowser() {
  const [category, setCategory] = useState<Category | "All">("All");
  const [sort, setSort] = useState<SortKey>("featured");
  const [query, setQuery] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const cat = params.get("category");
    if (cat && (categories as string[]).includes(cat)) {
      setCategory(cat as Category | "All");
    }
    const q = params.get("q");
    if (q) setQuery(q);
  }, []);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = products.filter((p) => {
      const inCat = category === "All" || p.category === category;
      const inQuery =
        !q ||
        `${p.name} ${p.category} ${p.color.name} ${p.fabric}`.toLowerCase().includes(q);
      return inCat && inQuery;
    });
    switch (sort) {
      case "price-asc":
        list = [...list].sort((a, b) => a.price - b.price);
        break;
      case "price-desc":
        list = [...list].sort((a, b) => b.price - a.price);
        break;
      case "name":
        list = [...list].sort((a, b) => a.name.localeCompare(b.name));
        break;
      default:
        break;
    }
    return list;
  }, [category, sort, query]);

  return (
    <>
      <div className="toolbar">
        <div className="container toolbar-inner">
          <div className="pills" role="group" aria-label="Filter by category">
            {categories.map((cat) => (
              <button
                key={cat}
                className={`pill${category === cat ? " active" : ""}`}
                onClick={() => setCategory(cat)}
                aria-pressed={category === cat}
              >
                {cat}
              </button>
            ))}
          </div>
          <div className="toolbar-tools">
            <label className="search-box">
              <Search size={16} style={{ color: "var(--muted)" }} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search kurtis…"
                aria-label="Search kurtis"
              />
            </label>
            <select
              className="select"
              value={sort}
              onChange={(e) => setSort(e.target.value as SortKey)}
              aria-label="Sort products"
            >
              <option value="featured">Featured</option>
              <option value="price-asc">Price · low to high</option>
              <option value="price-desc">Price · high to low</option>
              <option value="name">Name · A–Z</option>
            </select>
          </div>
        </div>
      </div>

      <div className="container" style={{ paddingBottom: "clamp(64px,9vw,120px)" }}>
        <p className="result-note" role="status">
          Showing {results.length} of {products.length} kurtis
          {category !== "All" ? ` in ${category}` : ""}
        </p>

        {results.length === 0 ? (
          <div className="empty-state">
            <h3>Nothing matches that search</h3>
            <p>Try a different colour, category or clear the search.</p>
            <button
              className="btn btn-outline"
              style={{ marginTop: 20 }}
              onClick={() => {
                setCategory("All");
                setQuery("");
              }}
            >
              Clear filters
            </button>
          </div>
        ) : (
          <div className="grid-products" style={{ marginTop: 24 }}>
            {results.map((p, i) => (
              <Reveal key={p.slug} delay={(i % 4) * 0.06}>
                <ProductCard product={p} />
              </Reveal>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
