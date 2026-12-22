import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  API_URL,
  deleteOrder,
  fetchOrders,
  fetchProducts,
  submitOrder,
  updateOrderStatus,
} from "./api/client.js";
import ProductCard from "./components/ProductCard.jsx";
import CartPanel from "./components/CartPanel.jsx";
import OrderTracker from "./components/OrderTracker.jsx";

export default function App() {
  const [activeTab, setActiveTab] = useState("store"); // "store" | "orders"
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [cart, setCart] = useState(() => {
    try {
      const saved = localStorage.getItem("velora_cart");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Catalog filters
  const [catalogSearch, setCatalogSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("All");

  // Order search & filters
  const [orderSearch, setOrderSearch] = useState("");
  const [orderStatusFilter, setOrderStatusFilter] = useState("all");

  // Status feedback
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [apiOnline, setApiOnline] = useState(true);
  const [toast, setToast] = useState("");

  function notify(msg) {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? "" : prev));
    }, 3200);
  }

  useEffect(() => {
    localStorage.setItem("velora_cart", JSON.stringify(cart));
  }, [cart]);

  const loadProducts = useCallback(async () => {
    setLoadingProducts(true);
    try {
      const data = await fetchProducts({ category: categoryFilter, q: catalogSearch });
      setProducts(data.products || []);
      setApiOnline(true);
    } catch (err) {
      setApiOnline(false);
      notify(`Backend offline (${API_URL}) — run npm run server`);
    } finally {
      setLoadingProducts(false);
    }
  }, [categoryFilter, catalogSearch]);

  const loadOrders = useCallback(async () => {
    setLoadingOrders(true);
    try {
      const data = await fetchOrders({ status: orderStatusFilter, q: orderSearch });
      setOrders(data.orders || []);
      setApiOnline(true);
    } catch {
      setApiOnline(false);
    } finally {
      setLoadingOrders(false);
    }
  }, [orderStatusFilter, orderSearch]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const categories = useMemo(() => {
    const base = ["All", "Hardware", "Audio", "Workspace", "Accessories"];
    return base;
  }, []);

  const cartCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );

  function handleAddToCart(product) {
    setCart((prev) => {
      const existing = prev.find((i) => i.id === product.id);
      if (existing) {
        if (existing.quantity >= product.stock) return prev;
        return prev.map((i) =>
          i.id === product.id ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [
        ...prev,
        {
          id: product.id,
          name: product.name,
          price: product.price,
          stock: product.stock,
          quantity: 1,
        },
      ];
    });
    notify(`Added ${product.name} to cart`);
  }

  function handleUpdateQty(productId, nextQty) {
    if (nextQty <= 0) {
      handleRemoveItem(productId);
      return;
    }
    setCart((prev) =>
      prev.map((i) =>
        i.id === productId ? { ...i, quantity: Math.min(i.stock, nextQty) } : i
      )
    );
  }

  function handleRemoveItem(productId) {
    setCart((prev) => prev.filter((i) => i.id !== productId));
  }

  async function handlePlaceOrder(payload) {
    setSubmittingOrder(true);
    try {
      const res = await submitOrder(payload);
      setCart([]);
      if (res.products) setProducts(res.products);
      await loadOrders();
      notify(`Order ${res.order.id} routed to ${res.order.fulfillmentHub}!`);
      setActiveTab("orders");
    } finally {
      setSubmittingOrder(false);
    }
  }

  async function handleAdvanceStatus(orderId, nextStatus) {
    try {
      await updateOrderStatus(orderId, nextStatus);
      await loadOrders();
      notify(`Order ${orderId} updated to ${nextStatus}`);
    } catch (err) {
      notify(err.message);
    }
  }

  async function handleDeleteOrder(orderId) {
    try {
      await deleteOrder(orderId);
      await loadOrders();
      notify(`Removed order ${orderId}`);
    } catch (err) {
      notify(err.message);
    }
  }

  return (
    <div className="page">
      <div className="bg-mesh" aria-hidden="true" />

      {/* Top Navigation */}
      <header className="navbar">
        <div className="container nav-inner">
          <div className="brand">
            <span className="brand-mark">VL</span>
            <div>
              <strong>Velora</strong>
              <span>Storefront &amp; Order Hub</span>
            </div>
          </div>

          <nav className="nav-tabs" aria-label="Main views">
            <button
              type="button"
              className={`nav-tab ${activeTab === "store" ? "active" : ""}`}
              onClick={() => setActiveTab("store")}
            >
              Product Catalog
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === "orders" ? "active" : ""}`}
              onClick={() => setActiveTab("orders")}
            >
              Order Search &amp; Tracking
              <span className="tab-badge">{orders.length}</span>
            </button>
          </nav>

          <div className="nav-right">
            <span className={`api-pill ${apiOnline ? "online" : "offline"}`} title={`VITE_API_URL = ${API_URL}`}>
              <span className="dot" />
              {apiOnline ? "API Ready" : "API Offline"}
            </span>
            <button
              type="button"
              className="cart-pill-btn"
              onClick={() => setActiveTab("store")}
            >
              Cart <strong>{cartCount}</strong>
            </button>
          </div>
        </div>
      </header>

      <main className="container main-content">
        <section className="hero-strip">
          <div>
            <span className="kicker">VITE_API_URL &rarr; {API_URL}</span>
            <h1>
              {activeTab === "store"
                ? "Curated Tech Catalog & Instant Order Routing"
                : "Live Order Search & Regional Fulfillment Tracking"}
            </h1>
          </div>
          <div className="hero-metrics">
            <div className="metric-box">
              <strong>{products.length}</strong>
              <span>Catalog Items</span>
            </div>
            <div className="metric-box">
              <strong>{orders.length}</strong>
              <span>Tracked Orders</span>
            </div>
          </div>
        </section>

        {activeTab === "store" ? (
          <div className="store-layout">
            <section className="catalog-column">
              <div className="catalog-toolbar">
                <div className="search-field">
                  <input
                    type="search"
                    value={catalogSearch}
                    onChange={(e) => setCatalogSearch(e.target.value)}
                    placeholder="Search keyboards, docks, audio, SKU..."
                  />
                </div>
                <div className="pill-group">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className={`pill ${categoryFilter === cat ? "active" : ""}`}
                      onClick={() => setCategoryFilter(cat)}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {loadingProducts ? (
                <div className="empty-panel">Loading catalog from {API_URL}...</div>
              ) : products.length === 0 ? (
                <div className="empty-panel">
                  No products found. Make sure the Express backend is running on {API_URL}.
                </div>
              ) : (
                <div className="product-grid">
                  {products.map((product) => {
                    const found = cart.find((i) => i.id === product.id);
                    return (
                      <ProductCard
                        key={product.id}
                        product={product}
                        cartQty={found ? found.quantity : 0}
                        onAdd={handleAddToCart}
                      />
                    );
                  })}
                </div>
              )}
            </section>

            <CartPanel
              items={cart}
              submitting={submittingOrder}
              onUpdateQty={handleUpdateQty}
              onRemove={handleRemoveItem}
              onClear={() => setCart([])}
              onPlaceOrder={handlePlaceOrder}
            />
          </div>
        ) : (
          <OrderTracker
            orders={orders}
            loading={loadingOrders}
            search={orderSearch}
            statusFilter={orderStatusFilter}
            onSearchChange={setOrderSearch}
            onStatusFilterChange={setOrderStatusFilter}
            onAdvanceStatus={handleAdvanceStatus}
            onDeleteOrder={handleDeleteOrder}
          />
        )}
      </main>

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
