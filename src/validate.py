import re

from .config import METHODS

PARENTS = {"category_id": "categories", "customer_id": "customers",
           "order_id": "orders", "product_id": "products"}


def validate(table: str, row: dict, keys: dict) -> None:
    for field, parent in PARENTS.items():
        if field in row and row[field] not in keys[parent]:
            raise ValueError(f"{field}: unknown {parent} ID")
    if "email" in row and not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", row["email"]):
        raise ValueError("email: invalid address")
    if table == "orders" and row["status"] not in {"Completed", "Cancelled", "Pending"}:
        raise ValueError("status: unknown order status")
    if table == "payments":
        if row["method"] not in METHODS or row["status"] not in {"Success", "Failed", "Pending"}:
            raise ValueError("Unknown payment method or status")
