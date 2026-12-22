# TechShop AI Business Data Assistant (FastAPI + Gemini Function Calling)

A lightweight **FastAPI** service wrapping a business product catalog (`products.json`) connected to a **Google Gemini** AI customer support assistant via automatic function calling. The assistant queries live API endpoints to answer customer questions about pricing, stock availability, warranties, and order totals without hallucinating data.

## Architecture
1. **`products.json`** — Sample electronics store inventory (IDs, names, categories, USD prices, stock levels, warranties, descriptions).
2. **`api.py`** — FastAPI REST service exposing 5 endpoints:
   - `GET /` — Health check
   - `GET /categories` — List available product categories
   - `GET /products` — Filter catalog by `category`, `max_price`, and `in_stock_only`
   - `GET /products/search?q=...` — Multi-word keyword search across product fields
   - `GET /products/{product_id}` — Lookup a specific product by ID
3. **`assistant.py`** — Interactive CLI assistant powered by the `google-genai` SDK (`gemini-3-flash-preview`) with 4 Python tool functions that call the FastAPI service in real time.

## Setup & Usage

### 1. Clone and Install
```bash
git clone [https://github.com/vhmedofficial/ai-business-data-api.git](https://github.com/vhmedofficial/ai-business-data-api.git)
cd ai-business-data-api
python -m venv .venv
```

Activate the virtual environment:
- **Windows (PowerShell):** `.\.venv\Scripts\Activate.ps1`
- **macOS / Linux:** `source .venv/bin/activate`

Install dependencies:
```bash
pip install -r requirements.txt
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` and add your Google AI Studio API key:
```env
GEMINI_API_KEY=your_gemini_api_key_here
CATALOG_API_URL=[http://127.0.0.1:8000](http://127.0.0.1:8000)
GEMINI_MODEL=gemini-3-flash-preview
```

### 3. Run the API & Assistant
Open **two terminals** with `.venv` active:

**Terminal 1 — Start FastAPI:**
```bash
uvicorn api:app --reload
```
Interactive Swagger docs are available at `http://127.0.0.1:8000/docs`.

**Terminal 2 — Start the AI Assistant:**
```bash
python assistant.py
```

## Example Queries
- *"What products do you have in stock under $15?"* → Calls `GET /products?max_price=15&in_stock_only=True`
- *"Is the HC-SR04 ultrasonic sensor available right now?"* → Calls `GET /products/search?q=HC-SR04+ultrasonic+sensor` and reports it is out of stock
- *"How much would 2 ESP32-S3 boards and 1 Smart Balance Charger cost?"* → Calls `GET /products/search` and calculates the exact **$67.00** total