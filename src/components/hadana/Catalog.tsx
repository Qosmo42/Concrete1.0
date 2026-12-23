"use client";

import { useMemo, useState } from "react";
import type { HProduct } from "@/lib/hadana";
import ProductCard from "./ProductCard";
import { ArrowUp, SearchIcon } from "./icons";

const PER_PAGE = 24;

export default function Catalog({ items }: { items: HProduct[] }) {
  const [q, setQ] = useState("");
  const [dir, setDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return items
      .filter((p) => !s || `${p.name} ${p.brand}`.toLowerCase().includes(s))
      .sort((a, b) => (dir === "asc" ? a.price - b.price : b.price - a.price));
  }, [items, q, dir]);
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  const cur = Math.min(page, pages);
  const shown = list.slice((cur - 1) * PER_PAGE, cur * PER_PAGE);

  return (
    <div className="hd-wrap">
      <div className="hd-tools">
        <label className="hd-search">
          <SearchIcon />
          <input type="search" placeholder="Search" aria-label="Search products" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        </label>
        <label className="hd-sort">
          Sort by:
          <select value={dir} onChange={(e) => setDir(e.target.value as "asc" | "desc")}>
            <option value="desc">High to Low</option>
            <option value="asc">Low to High</option>
          </select>
        </label>
      </div>
      {shown.length ? (
        <div className="hd-grid">{shown.map((p, i) => <ProductCard key={p.id} p={p} priority={i < 4} />)}</div>
      ) : (
        <p className="py-24 text-center text-[#6b665f]">No products match “{q}”.</p>
      )}
      <nav className="hd-pager" aria-label="Pagination">
        <div>
          <button type="button" disabled={cur === 1} onClick={() => setPage(cur - 1)} aria-label="Previous page">«</button>
          <span className="cur">Page {cur}</span>
          <button type="button" disabled={cur === pages} onClick={() => setPage(cur + 1)} aria-label="Next page">»</button>
        </div>
      </nav>
      <button type="button" className="hd-top" aria-label="Back to top" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}><ArrowUp /></button>
    </div>
  );
}
