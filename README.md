# Velora — React (Vite) Storefront & Order Routing Hub

A full-stack e-commerce storefront and order routing app built with **React + Vite** (`App.jsx`, `CartPanel.jsx`, `ProductCard.jsx`, `OrderTracker.jsx`), **`VITE_API_URL`** environment configuration (ready for Vercel deployment), and an **Express** order-routing backend.

## Project Structure
- `client/` — React + Vite frontend (`src/App.jsx`, `src/components/CartPanel.jsx`, `src/api/client.js`, `.env`, `vercel.json`)
- `server/` — Express backend (`server.js`, `data/store.json`) handling product catalog, cart checkout/order routing, and order search/filtering

## Run Locally (Two Terminals in VS Code)

1. **Terminal 1 — Start the Express Backend** (runs on `http://localhost:5050`):
   ```powershell
   npm run server
   ```
2. **Terminal 2 — Start the React Vite Frontend** (runs on `http://localhost:5173`):
   ```powershell
   npm run client
   ```
3. Open **http://localhost:5173** in your browser.

## Deploying the Frontend to Vercel
1. Deploy `server/` to Render, Railway, or Fly.io and copy your backend URL (e.g., `https://my-orders-api.onrender.com`).
2. Import `client/` in **Vercel** and add the Environment Variable:
   ```env
   VITE_API_URL=https://my-orders-api.onrender.com
   ```
3. `src/api/client.js` automatically routes all catalog, checkout, and order-tracking requests to `VITE_API_URL`.
