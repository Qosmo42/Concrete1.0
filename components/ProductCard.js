import { ArrowRight } from 'lucide-react';
import { getCategoryLabel } from '../data/products';

export default function ProductCard({ product, onSelect }) {
  return (
    <button
      type="button"
      className="product-card"
      onClick={() => onSelect(product)}
    >
      <div className="product-media">
        <img
          src={product.image}
          alt={product.name}
          width={800}
          height={600}
          loading="lazy"
          decoding="async"
        />
        <span className="cat-badge">{getCategoryLabel(product.category)}</span>
      </div>

      <div className="product-body">
        <h3>{product.name}</h3>
        <p>{product.description}</p>
        <span className="view-details">
          View Details <ArrowRight size={16} />
        </span>
      </div>
    </button>
  );
}
