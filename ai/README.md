# AI Service — Smart Product Advisor & Comparator (`/ai`)

> **Status:** Scaffolded in Phase 1; Full implementation scheduled for **Phase 4** (Habibur Rahman + Team).

## Purpose

A decoupled AI microservice providing two headlining e-commerce capabilities:

1. **Smart Shopping Advisor (`POST /ai/recommend`)**: Accepts a natural-language user query (e.g., *"Best noise-cancelling headphones under $250 for studying"*) + catalog context and returns ranked product recommendations with plain-English reasoning.
2. **Product Comparator (`POST /ai/compare`)**: Accepts 2–4 product IDs and generates a structured side-by-side comparison matrix (pros, cons, best-for persona, value score).

## Phase 4 Planned API Contract

### `POST /ai/recommend`
```json
{
  "query": "Ergonomic setup for a student under $300",
  "budgetMax": 300,
  "catalog": [
    { "id": "prod_1", "title": "...", "price": 129.99, "category": "Home Office", "rating": 4.8 }
  ]
}
```

**Response Envelope:**
```json
{
  "success": true,
  "data": {
    "summary": "Here are the best options within your $300 budget...",
    "recommendations": [
      { "productId": "prod_1", "reason": "High rating and strong value for study setups.", "matchScore": 0.94 }
    ]
  },
  "message": "Recommendations generated",
  "error": null
}
```

### `POST /ai/compare`
```json
{
  "productIds": ["prod_1", "prod_2"]
}
```

## Environment Variables (`.env.example` for Phase 4)

```env
AI_PORT=5000
LLM_PROVIDER=gemini
LLM_API_KEY=your-api-key-here
BACKEND_API_URL=http://localhost:4000/api
```
