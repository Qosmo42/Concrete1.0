import json
from pathlib import Path
from typing import Optional
from fastapi import FastAPI, HTTPException, Query

app = FastAPI(
    title="TechShop Product Catalog API",
    description="Small FastAPI service wrapping products.json for AI function calling.",
    version="1.0.0",
)

DATA_FILE = Path(__file__).parent / "products.json"


def load_products() -> list[dict]:
    with DATA_FILE.open("r", encoding="utf-8") as f:
        return json.load(f)


@app.get("/")
def health_check():
    return {"status": "ok", "message": "TechShop Product Catalog API is running."}


@app.get("/categories")
def get_categories():
    products = load_products()
    categories = sorted({p["category"] for p in products})
    return {"categories": categories}


@app.get("/products")
def list_products(
    category: Optional[str] = None,
    max_price: Optional[float] = None,
    in_stock_only: bool = False,
):
    products = load_products()
    if category:
        products = [p for p in products if p["category"].lower() == category.lower()]
    if max_price is not None:
        products = [p for p in products if p["price_usd"] <= max_price]
    if in_stock_only:
        products = [p for p in products if p["stock"] > 0]
    return {"count": len(products), "products": products}


@app.get("/products/search")
def search_products(q: str = Query(..., min_length=1, description="Search keyword")):
    words = q.lower().split()
    products = load_products()
    matches = [
        p
        for p in products
        if all(
            w in f"{p['id']} {p['name']} {p['category']} {p['description']}".lower()
            for w in words
        )
    ]
    return {"query": q, "count": len(matches), "products": matches}


@app.get("/products/{product_id}")
def get_product(product_id: str):
    products = load_products()
    for product in products:
        if product["id"].lower() == product_id.lower():
            return product
    raise HTTPException(status_code=404, detail=f"Product '{product_id}' not found.")