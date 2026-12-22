import React, { useState } from "react";

function formatMoney(n) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(Number(n) || 0);
}

const REGIONS = ["West Africa", "North America", "Europe", "Asia-Pacific"];

export default function CartPanel({
  items,
  submitting,
  onUpdateQty,
  onRemove,
  onClear,
  onPlaceOrder,
}) {
  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [region, setRegion] = useState("West Africa");
  const [error, setError] = useState("");

  const subtotal = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
  const shipping = subtotal === 0 || subtotal >= 150 ? 0 : 12;
  const tax = subtotal * 0.05;
  const total = subtotal + shipping + tax;
  const totalCount = items.reduce((sum, i) => sum + i.quantity, 0);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    if (items.length === 0) {
      setError("Add at least one item to your cart first.");
      return;
    }
    try {
      await onPlaceOrder({
        customerName: customerName.trim(),
        customerEmail: customerEmail.trim(),
        region,
        items: items.map((i) => ({ productId: i.id, quantity: i.quantity })),
      });
      setCustomerName("");
      setCustomerEmail("");
    } catch (err) {
      setError(err.message || "Failed to place order.");
    }
  }

  return (
    <aside className="cart-panel" aria-label="Shopping Cart">
      <div className="cart-header">
        <div>
          <h2>Your Cart</h2>
          <span className="cart-sub">
            {totalCount} {totalCount === 1 ? "item" : "items"} selected
          </span>
        </div>
        {items.length > 0 && (
          <button type="button" className="text-btn danger" onClick={onClear}>
            Clear
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="cart-empty">
          <p>Your cart is empty.</p>
          <span>Add products from the catalog to route a new order.</span>
        </div>
      ) : (
        <div className="cart-items">
          {items.map((item) => (
            <div className="cart-row" key={item.id}>
              <div className="cart-row-info">
                <strong>{item.name}</strong>
                <span>
                  {formatMoney(item.price)} &times; {item.quantity}
                </span>
              </div>
              <div className="cart-row-controls">
                <div className="qty-stepper">
                  <button
                    type="button"
                    aria-label={`Decrease quantity for ${item.name}`}
                    onClick={() => onUpdateQty(item.id, item.quantity - 1)}
                  >
                    &minus;
                  </button>
                  <span>{item.quantity}</span>
                  <button
                    type="button"
                    aria-label={`Increase quantity for ${item.name}`}
                    disabled={item.quantity >= item.stock}
                    onClick={() => onUpdateQty(item.id, item.quantity + 1)}
                  >
                    +
                  </button>
                </div>
                <button
                  type="button"
                  className="remove-btn"
                  aria-label={`Remove ${item.name}`}
                  onClick={() => onRemove(item.id)}
                >
                  &times;
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="cart-summary">
        <div>
          <span>Subtotal</span>
          <span className="mono">{formatMoney(subtotal)}</span>
        </div>
        <div>
          <span>Shipping {subtotal > 0 && subtotal < 150 ? "(Free over $150)" : ""}</span>
          <span className="mono">{shipping === 0 ? "Free" : formatMoney(shipping)}</span>
        </div>
        <div>
          <span>Estimated Tax (5%)</span>
          <span className="mono">{formatMoney(tax)}</span>
        </div>
        <div className="cart-total">
          <strong>Total</strong>
          <strong className="mono">{formatMoney(total)}</strong>
        </div>
      </div>

      <form className="checkout-form" onSubmit={handleSubmit}>
        <h3>Order Routing Details</h3>

        <div className="field">
          <label htmlFor="checkout-name">Customer Name</label>
          <input
            id="checkout-name"
            type="text"
            placeholder="e.g. Usama Hassan"
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            required
          />
        </div>

        <div className="field">
          <label htmlFor="checkout-email">Email Address</label>
          <input
            id="checkout-email"
            type="email"
            placeholder="customer@example.com"
            value={customerEmail}
            onChange={(e) => setCustomerEmail(e.target.value)}
            required
          />
        </div>

        <div className="field">
          <label htmlFor="checkout-region">Fulfillment Region</label>
          <select
            id="checkout-region"
            value={region}
            onChange={(e) => setRegion(e.target.value)}
          >
            {REGIONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>

        {error && <p className="form-error">{error}</p>}

        <button
          type="submit"
          className="btn-primary btn-full"
          disabled={items.length === 0 || submitting}
        >
          {submitting ? "Routing Order..." : `Place Order (${formatMoney(total)})`}
        </button>
      </form>
    </aside>
  );
}
