'use client';

import { categories, getCategoryCount } from '../data/products';

// Product Categories grid.
// Clicking a card jumps to the Products section and applies that filter
// (ProductGrid listens for the `he:category` event).
export default function Categories() {
  const handleSelect = (id) => {
    window.dispatchEvent(new CustomEvent('he:category', { detail: id }));
    document.getElementById('products')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="cat-grid">
      {categories
        .filter((c) => c.id !== 'all')
        .map((cat) => (
          <button
            key={cat.id}
            type="button"
            className="cat-card"
            onClick={() => handleSelect(cat.id)}
          >
            <span className="cat-emoji" aria-hidden="true">
              {cat.emoji}
            </span>
            <b>{cat.label}</b>
            <span className="count">{getCategoryCount(cat.id)} Products</span>
          </button>
        ))}
    </div>
  );
}
