import React from "react";

function formatMoney(n) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(Number(n) || 0);
}

export default function ProductCard({ product, cartQty, onAdd }) {
  const outOfStock = product.stock <= 0;
  const maxReached = cartQty >= product.stock;

  return (
    <article className="product-card">
      <div
        className="product-visual"
        style={{
          "--card-accent": product.accent || "#38bdf8",
        }}
      >
        <span className="product-badge">{product.badge}</span>
        <span className="product-sku">{product.sku}</span>
        <div className="visual-orb" aria-hidden="true" />
        <span className="visual-category">{product.category}</span>
      </div>

      <div className="product-body">
        <div className="product-meta-row">
          <span className="stock-tag" data-low={product.stock <= 10 ? "true" : "false"}>
            {outOfStock ? "Out of stock" : `${product.stock} in stock`}
          </span>
          <span className="rating-tag">★ {Number(product.rating).toFixed(1)}</span>
        </div>

        <h3>{product.name}</h3>
        <p>{product.description}</p>

        <div className="product-footer">
          <div className="price-wrap">
            <span className="price">{formatMoney(product.price)}</span>
            {cartQty > 0 && <span className="in-cart-pill">{cartQty} in cart</span>}
          </div>

          <button
            type="button"
            className="btn-primary btn-sm"
            disabled={outOfStock || maxReached}
            onClick={() => onAdd(product)}
          >
            {outOfStock ? "Sold Out" : maxReached ? "Max Added" : "+ Add to Cart"}
          </button>
        </div>
      </div>
    </article>
  );
}
