# CampusBite AI

A modern, responsive React + TypeScript + Vite + Tailwind CSS web application designed as the frontend foundation for smart campus meal discovery.

## Design Direction
- Warm orange (`#EA580C` / `#F97316`), soft cream (`#FFF8F0` / `#FDF1E3`), and white palette
- Editorial typography combining **Plus Jakarta Sans**, **DM Sans**, and **Fraunces** italic accents
- Fully responsive layout for desktop, tablet, and mobile viewports
- Accessible sticky navigation bar with mobile drawer

## Current Scope (Honest Status)
This repository implements **Phase 1: initial frontend setup and landing page**.
- No live Swiggy integration or mocked Swiggy payloads
- No fabricated customer statistics, ratings, or restaurant listings
- No fake ordering, cart, or checkout functionality

All external integration boundaries are prepared cleanly under `src/services/` and `src/types/` and transparently report their unconfigured state until real endpoints are provided.

## Project Structure

```text
CampusBite-AI/
├── public/
│   └── favicon.svg
├── src/
│   ├── assets/              # Static images (hero food photography)
│   ├── components/
│   │   ├── ui/              # Reusable primitives (Badge, Button, Card, Container, SectionHeading)
│   │   ├── layout/          # Navbar & Footer
│   │   └── landing/         # Hero, Features, HowItWorks, Preview, Architecture, StatusCTA
│   ├── config/
│   │   └── env.ts           # Typed environment variables for future integrations
│   ├── data/
│   │   └── landing.ts       # Landing copy, nav links, feature items, integration layers
│   ├── hooks/
│   │   └── useScrolled.ts   # Sticky navbar scroll listener
│   ├── pages/
│   │   └── HomePage.tsx     # Page composition
│   ├── services/
│   │   ├── api/             # Backend HTTP API client contract
│   │   ├── ai/              # AI recommendation service contract
│   │   └── mcp/             # Swiggy MCP backend-proxy status contract
│   ├── types/               # Shared domain & integration TypeScript types
│   ├── App.tsx
│   ├── main.tsx
│   └── index.css            # Tailwind CSS v4 theme tokens
├── .env.example
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

## Setup & Commands

```bash
# Install dependencies
npm install

# Start the local development server
npm run dev

# Type-check TypeScript
npm run typecheck

# Create a production build
npm run build

# Preview the production build locally
npm run preview
```

## Future Integration Environment Variables
Copy `.env.example` to `.env.local` when connecting real backend services:

- `VITE_API_BASE_URL` — Base URL for the future CampusBite backend API
- `VITE_AI_SERVICE_URL` — Endpoint for the future AI recommendation service
- `VITE_SWIGGY_MCP_PROXY_URL` — Server-side proxy endpoint for future Swiggy MCP integration (never place Swiggy secrets or MCP tokens directly in frontend env vars)
