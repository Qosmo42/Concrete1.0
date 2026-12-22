/**
 * Express Backend — Product Catalog & Order Routing API
 * Serves:
 *   GET    /api/health
 *   GET    /api/products?category=&q=
 *   GET    /api/orders?status=&q=
 *   POST   /api/orders
 *   PATCH  /api/orders/:id/status
 *   DELETE /api/orders/:id
 */

const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = Number(process.env.PORT) || 5050;
const STORE_PATH = path.join(__dirname, "data", "store.json");

app.use(cors());
app.use(express.json());

const REGION_HUBS = {
  "West Africa": "Lagos Distribution Hub",
  "North America": "New York East Hub",
  Europe: "London Fulfillment Center",
  "Asia-Pacific": "Singapore Logistics Hub",
};

const VALID_STATUSES = ["received", "processing", "shipped", "delivered"];

function readStore() {
  const raw = fs.readFileSync(STORE_PATH, "utf8");
  return JSON.parse(raw);
}

function writeStore(data) {
  const tmp = STORE_PATH + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tmp, STORE_PATH);
}

// Health check
app.get("/api/health", (req, res) => {
  res.json({ ok: true, service: "order-routing-backend", timestamp: new Date().toISOString() });
});

// Load & filter product catalog
app.get("/api/products", (req, res) => {
  const store = readStore();
  const category = String(req.query.category || "All").trim();
  const q = String(req.query.q || "").trim().toLowerCase();

  let products = store.products;
  if (category && category !== "All") {
    products = products.filter((p) => p.category.toLowerCase() === category.toLowerCase());
  }
  if (q) {
    products = products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
    );
  }

  res.json({ products });
});

// Search & filter orders
app.get("/api/orders", (req, res) => {
  const store = readStore();
  const status = String(req.query.status || "all").trim().toLowerCase();
  const q = String(req.query.q || "").trim().toLowerCase();

  let orders = store.orders;
  if (status && status !== "all") {
    orders = orders.filter((o) => o.status.toLowerCase() === status);
  }
  if (q) {
    orders = orders.filter((o) => {
      const itemNames = (o.items || []).map((i) => i.name).join(" ");
      return (
        o.id.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerEmail.toLowerCase().includes(q) ||
        o.fulfillmentHub.toLowerCase().includes(q) ||
        itemNames.toLowerCase().includes(q)
      );
    });
  }

  res.json({ orders });
});

// Place & route a new order from CartPanel
app.post("/api/orders", (req, res) => {
  const { customerName, customerEmail, region = "West Africa", items } = req.body || {};

  if (!customerName || !String(customerName).trim()) {
    return res.status(400).json({ error: "Customer name is required." });
  }
  if (!customerEmail || !String(customerEmail).includes("@")) {
    return res.status(400).json({ error: "Valid customer email is required." });
  }
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: "Your cart is empty." });
  }

  const store = readStore();
  const verifiedItems = [];

  for (const entry of items) {
    const prod = store.products.find((p) => p.id === entry.productId);
    if (!prod) {
      return res.status(400).json({ error: `Product not found: ${entry.productId}` });
    }
    const qty = Math.max(1, Math.floor(Number(entry.quantity) || 1));
    if (prod.stock < qty) {
      return res.status(400).json({ error: `Only ${prod.stock} left in stock for ${prod.name}.` });
    }
    verifiedItems.push({
      productId: prod.id,
      name: prod.name,
      price: prod.price,
      quantity: qty,
    });
  }

  // Deduct stock
  for (const item of verifiedItems) {
    const prod = store.products.find((p) => p.id === item.productId);
    if (prod) prod.stock = Math.max(0, prod.stock - item.quantity);
  }

  const subtotal = Number(
    verifiedItems.reduce((sum, i) => sum + i.price * i.quantity, 0).toFixed(2)
  );
  const shipping = subtotal >= 150 ? 0 : 12.0;
  const tax = Number((subtotal * 0.05).toFixed(2));
  const total = Number((subtotal + shipping + tax).toFixed(2));

  const orderId = `ORD-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const fulfillmentHub = REGION_HUBS[region] || "Global Express Hub";

  const newOrder = {
    id: orderId,
    customerName: String(customerName).trim(),
    customerEmail: String(customerEmail).trim().toLowerCase(),
    region,
    fulfillmentHub,
    status: "received",
    items: verifiedItems,
    subtotal,
    shipping,
    tax,
    total,
    createdAt: new Date().toISOString(),
  };

  store.orders.unshift(newOrder);
  writeStore(store);

  res.status(201).json({ order: newOrder, products: store.products });
});

// Route / advance order status
app.patch("/api/orders/:id/status", (req, res) => {
  const { status } = req.body || {};
  if (!VALID_STATUSES.includes(status)) {
    return res.status(400).json({ error: `Status must be one of: ${VALID_STATUSES.join(", ")}` });
  }

  const store = readStore();
  const order = store.orders.find((o) => o.id === req.params.id);
  if (!order) {
    return res.status(404).json({ error: "Order not found." });
  }

  order.status = status;
  order.updatedAt = new Date().toISOString();
  writeStore(store);

  res.json({ order });
});

// Cancel / delete order
app.delete("/api/orders/:id", (req, res) => {
  const store = readStore();
  const before = store.orders.length;
  store.orders = store.orders.filter((o) => o.id !== req.params.id);
  if (store.orders.length === before) {
    return res.status(404).json({ error: "Order not found." });
  }
  writeStore(store);
  res.json({ deleted: true, id: req.params.id });
});

app.listen(PORT, () => {
  console.log(`Order Routing Backend running at http://localhost:${PORT}`);
});
