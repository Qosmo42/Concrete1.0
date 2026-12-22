/**
 * API Client configured with Vite's VITE_API_URL environment variable.
 * - Locally: reads VITE_API_URL from client/.env (default http://localhost:5050)
 * - On Vercel: set VITE_API_URL in Project Settings -> Environment Variables
 */

export const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:5050").replace(/\/+$/, "");

async function request(path, options = {}) {
  const res = await fetch(`${API_URL}${path}`, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `API request failed (${res.status})`);
  }
  return data;
}

export function fetchProducts({ category = "All", q = "" } = {}) {
  const params = new URLSearchParams();
  if (category && category !== "All") params.set("category", category);
  if (q.trim()) params.set("q", q.trim());
  const qs = params.toString();
  return request(`/api/products${qs ? `?${qs}` : ""}`);
}

export function fetchOrders({ status = "all", q = "" } = {}) {
  const params = new URLSearchParams();
  if (status && status !== "all") params.set("status", status);
  if (q.trim()) params.set("q", q.trim());
  const qs = params.toString();
  return request(`/api/orders${qs ? `?${qs}` : ""}`);
}

export function submitOrder(payload) {
  return request("/api/orders", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateOrderStatus(orderId, status) {
  return request(`/api/orders/${encodeURIComponent(orderId)}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}

export function deleteOrder(orderId) {
  return request(`/api/orders/${encodeURIComponent(orderId)}`, {
    method: "DELETE",
  });
}
