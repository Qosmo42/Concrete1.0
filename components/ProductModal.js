'use client';

import { useEffect, useRef } from 'react';
import { X, CheckCircle2, Info } from 'lucide-react';
import { getCategoryLabel } from '../data/products';

export default function ProductModal({ product, onClose }) {
  const closeRef = useRef(null);

  // Escape key + body scroll lock
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();

    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  if (!product) return null;

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-modal-title"
      onClick={onClose}
    >
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="modal-close" onClick={onClose} ref={closeRef} aria-label="Close details">
          <X size={22} />
        </button>

        <div className="modal-grid">
          <div className="modal-media">
            <img src={product.image} alt={product.name} width={800} height={600} />
          </div>

          <div className="modal-body">
            <span className="cat-badge-static">{getCategoryLabel(product.category)}</span>
            <h3 id="product-modal-title">{product.name}</h3>
            <p className="desc">{product.description}</p>

            {product.features?.length > 0 && (
              <ul className="feature-list">
                {product.features.map((f) => (
                  <li key={f}>
                    <CheckCircle2 size={17} /> {f}
                  </li>
                ))}
              </ul>
            )}

            <p className="modal-note">
              <Info size={16} /> कीमत और उपलब्धता की जानकारी के लिए कृपया संपर्क करें।
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
