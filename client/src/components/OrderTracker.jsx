import React from "react";

const STATUS_FLOW = ["received", "processing", "shipped", "delivered"];

function formatMoney(n) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(Number(n) || 0);
}

function formatDate(iso) {
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export default function OrderTracker({
  orders,
  loading,
  search,
  statusFilter,
  onSearchChange,
  onStatusFilterChange,
  onAdvanceStatus,
  onDeleteOrder,
}) {
  return (
    <section className="orders-section">
      <div className="orders-toolbar">
        <div className="search-field">
          <input
            type="search"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search by Order ID (ORD-...), customer, hub, or item..."
          />
        </div>

        <div className="pill-group" role="tablist" aria-label="Filter orders by status">
          {["all", ...STATUS_FLOW].map((st) => (
            <button
              key={st}
              type="button"
              className={`pill ${statusFilter === st ? "active" : ""}`}
              onClick={() => onStatusFilterChange(st)}
            >
              {st === "all" ? "All Orders" : st}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="empty-panel">Loading orders from backend...</div>
      ) : orders.length === 0 ? (
        <div className="empty-panel">
          No orders match your search or status filter. Place an order from the Storefront tab!
        </div>
      ) : (
        <div className="orders-grid">
          {orders.map((order) => {
            const idx = STATUS_FLOW.indexOf(order.status);
            const nextStatus = idx >= 0 && idx < STATUS_FLOW.length - 1 ? STATUS_FLOW[idx + 1] : null;

            return (
              <article className="order-card" key={order.id}>
                <div className="order-card-head">
                  <div>
                    <span className="order-id">{order.id}</span>
                    <span className="order-date">{formatDate(order.createdAt)}</span>
                  </div>
                  <span className={`status-pill ${order.status}`}>{order.status}</span>
                </div>

                <div className="order-customer">
                  <strong>{order.customerName}</strong>
                  <span>{order.customerEmail}</span>
                  <span className="hub-tag">
                    Routed &rarr; {order.fulfillmentHub} ({order.region})
                  </span>
                </div>

                {/* 4-step Fulfillment Timeline */}
                <div className="timeline" aria-label="Order progress">
                  {STATUS_FLOW.map((step, stepIdx) => (
                    <div
                      key={step}
                      className={`timeline-step ${stepIdx <= idx ? "done" : ""}`}
                    >
                      <span className="step-dot" />
                      <span>{step}</span>
                    </div>
                  ))}
                </div>

                <ul className="order-items-list">
                  {order.items.map((it, i) => (
                    <li key={`${order.id}-${i}`}>
                      <span>
                        {it.quantity}&times; {it.name}
                      </span>
                      <span className="mono">{formatMoney(it.price * it.quantity)}</span>
                    </li>
                  ))}
                </ul>

                <div className="order-card-footer">
                  <div className="order-total">
                    <span>Total Paid</span>
                    <strong className="mono">{formatMoney(order.total)}</strong>
                  </div>

                  <div className="order-actions">
                    {nextStatus && (
                      <button
                        type="button"
                        className="btn-secondary btn-sm"
                        onClick={() => onAdvanceStatus(order.id, nextStatus)}
                      >
                        Mark {nextStatus} &rarr;
                      </button>
                    )}
                    <button
                      type="button"
                      className="text-btn danger"
                      onClick={() => onDeleteOrder(order.id)}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
