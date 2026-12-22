import os
import requests
from dotenv import load_dotenv
from google import genai
from google.genai import types

load_dotenv(override=True)

API_BASE_URL = os.getenv("CATALOG_API_URL", "http://127.0.0.1:8000").strip()
MODEL_NAME = os.getenv("GEMINI_MODEL", "gemini-3-flash-preview").strip()


def list_categories() -> dict:
    """List all product categories available in the store catalog."""
    print("  [Tool Call] GET /categories")
    r = requests.get(f"{API_BASE_URL}/categories", timeout=10)
    return r.json()


def list_products(
    category: str = "",
    max_price: float = 0.0,
    in_stock_only: bool = False,
) -> dict:
    """List store products with optional filtering.

    Args:
        category: Optional category name (e.g., 'Microcontrollers', 'Sensors', 'Motors', 'Power'). Leave empty for all.
        max_price: Optional maximum price in USD. Use 0.0 for no price limit.
        in_stock_only: Set True to return only products currently in stock.
    """
    params = {}
    if category:
        params["category"] = category
    if max_price > 0:
        params["max_price"] = max_price
    if in_stock_only:
        params["in_stock_only"] = True
    print(f"  [Tool Call] GET /products params={params}")
    r = requests.get(f"{API_BASE_URL}/products", params=params, timeout=10)
    return r.json()


def search_products(query: str) -> dict:
    """Search the product catalog by keyword across names, categories, and descriptions.

    Args:
        query: Search term such as 'ESP32', 'ultrasonic', 'battery', or 'motor'.
    """
    print(f"  [Tool Call] GET /products/search?q={query}")
    r = requests.get(f"{API_BASE_URL}/products/search", params={"q": query}, timeout=10)
    return r.json()


def get_product_details(product_id: str) -> dict:
    """Fetch exact price, stock, warranty, and specs for a specific product ID.

    Args:
        product_id: The catalog ID such as 'MCU-01' or 'SBC-01'.
    """
    print(f"  [Tool Call] GET /products/{product_id}")
    r = requests.get(f"{API_BASE_URL}/products/{product_id}", timeout=10)
    return r.json()


SYSTEM_INSTRUCTION = (
    "You are a helpful customer support assistant for TechShop. "
    "Always use the catalog API tools to check real prices, stock availability, "
    "and warranty details before answering. Never guess prices or stock counts. "
    "If an item has stock 0, clearly tell the customer it is currently out of stock."
)


def main():
    api_key = os.getenv("GEMINI_API_KEY", "").strip().strip('"').strip("'")
    if not api_key:
        raise ValueError("Missing GEMINI_API_KEY in .env file.")

    client = genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(api_version="v1beta"),
    )
    chat = client.chats.create(
        model=MODEL_NAME,
        config=types.GenerateContentConfig(
            system_instruction=SYSTEM_INSTRUCTION,
            tools=[list_categories, list_products, search_products, get_product_details],
            temperature=0.2,
        ),
    )

    print("TechShop AI Assistant connected to FastAPI at", API_BASE_URL)
    print("Type a customer question (or 'exit' to quit).\n")
    print("Try asking:")
    print("  1) What products do you have in stock under $15?")
    print("  2) Is the HC-SR04 ultrasonic sensor available right now?")
    print("  3) How much would 2 ESP32-S3 boards and 1 Smart Balance Charger cost?\n")

    while True:
        user_msg = input("Customer: ").strip()
        if not user_msg:
            continue
        if user_msg.lower() in {"exit", "quit"}:
            break

        response = chat.send_message(user_msg)
        print(f"\nAssistant: {response.text}\n")


if __name__ == "__main__":
    main()