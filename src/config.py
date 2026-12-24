from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
COLUMNS = {
    "categories": "id name".split(),
    "customers": "id name email city state".split(),
    "products": "id category_id name price".split(),
    "orders": "id customer_id ordered_on status".split(),
    "order_items": "id order_id product_id quantity unit_price".split(),
    "payments": "id order_id method status amount".split(),
    "shipments": "id order_id promised_on delivered_on".split(),
}
METHODS = ("UPI", "Credit Card", "Debit Card", "Cash On Delivery", "Net Banking")
JSON_TABLES = {"payments", "shipments"}
