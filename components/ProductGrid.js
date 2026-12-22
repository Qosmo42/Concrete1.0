'use client';

import { useEffect, useMemo, useState } from 'react';
import { Search, PackageSearch } from 'lucide-react';
import { products, categories, getCategoryCount } from '../data/products';
import ProductCard from './ProductCard';
import ProductModal from './ProductModal';

export default function ProductGrid() {
  const [active, setActive] = useState('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(null);

  // Category cards (section 5.3) tell us which filter to apply
  useEffect(() => {
    const onCategory = (e) => setActive(e.detail);
    window.addEventListener('he:category', onCategory);
    return () => window.removeEventListener('he:category', onCategory);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((p) => {
      const inCategory = active === 'all' || p.category === active;
      const inSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q);
      return inCategory && inSearch;
    });
  }, [active, query]);

  return (
    <>
      <div className="products-head">
        <div>
          <span className="section-tag">Our Products</span>
          <h2 className="section-title">
            उपलब्ध <span>सभी Products</span>
          </h2>
          <p className="section-sub" style={{ marginBottom: 0 }}>
            किसी भी Product पर Click करके उसकी पूरी जानकारी देखें।
          </p>
        </div>

        <div className="search-box">
          <span className="search-icon">
            <Search size={19} />
          </span>
          <input
            type="search"
            placeholder="Product खोजें…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search products"
          />
        </div>
      </div>

      <div className="filter-row" role="group" aria-label="Filter products by category">
        {categories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            className={`chip${active === cat.id ? ' active' : ''}`}
            onClick={() => setActive(cat.id)}
            aria-pressed={active === cat.id}
          >
            <span aria-hidden="true">{cat.emoji}</span> {cat.label}
            <span className="chip-count">{getCategoryCount(cat.id)}</span>
          </button>
        ))}
      </div>

      <div className="product-grid">
        {filtered.length > 0 ? (
          filtered.map((p) => <ProductCard key={p.id} product={p} onSelect={setSelected} />)
        ) : (
          <div className="empty-state">
            <PackageSearch size={44} color="#c62828" style={{ margin: '0 auto' }} />
            <h3>कोई Product नहीं मिला</h3>
            <p>दूसरा नाम या Category आज़माएँ।</p>
          </div>
        )}
      </div>

      {selected && <ProductModal product={selected} onClose={() => setSelected(null)} />}
    </>
  );
}
