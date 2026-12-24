import csv
import json
import random
from contextlib import ExitStack
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path

from faker import Faker

from .config import COLUMNS, JSON_TABLES, METHODS

LOCATIONS = (("Mumbai", "Maharashtra"), ("Kolkata", "West Bengal"),
             ("Chennai", "Tamil Nadu"), ("Bengaluru", "Karnataka"),
             ("Jaipur", "Rajasthan"), ("Kochi", "Kerala"))
GOODS = (("Electronics", "Speaker"), ("Clothing", "Shirt"),
         ("Home", "Lamp"), ("Kitchen", "Kettle"), ("Sports", "Racket"))


def generate(folder: Path, customers: int, products: int, orders: int, seed: int) -> None:
    if min(customers, products, orders) < 1:
        raise ValueError("Dataset sizes must be positive")
    rng = random.Random(seed)
    fake = Faker("en_IN")
    fake.seed_instance(seed)
    folder.mkdir(parents=True, exist_ok=True)
    with ExitStack() as stack:
        writers = {}
        for table, columns in COLUMNS.items():
            suffix = "jsonl" if table in JSON_TABLES else "csv"
            file = stack.enter_context((folder / f"{table}.{suffix}").open(
                "w", encoding="utf-8", newline=""))
            if table in JSON_TABLES:
                writers[table] = lambda row, f=file: f.write(json.dumps(row) + "\n")
            else:
                writer = csv.DictWriter(file, fieldnames=columns)
                writer.writeheader()
                writers[table] = writer.writerow

        def emit(table: str, *values: object) -> None:
            writers[table](dict(zip(COLUMNS[table], values, strict=True)))

        for key, (category, _) in enumerate(GOODS, 1):
            emit("categories", key, category)
        for key in range(1, customers + 1):
            emit("customers", key, fake.name(), f"buyer{key}@example.in", *rng.choice(LOCATIONS))
        prices = {}
        for key in range(1, products + 1):
            cat = rng.randrange(len(GOODS))
            prices[key] = Decimal(rng.randint(9900, 2499900)) / 100
            emit("products", key, cat + 1, f"{GOODS[cat][1]} {key}", prices[key])
        item = 0
        for key in range(1, orders + 1):
            day = date(2025, 1, 1) + timedelta(days=rng.randrange(365))
            status = rng.choices(("Completed", "Cancelled", "Pending"), (88, 8, 4))[0]
            emit("orders", key, rng.randint(1, customers), day, status)
            amount = Decimal(0)
            for _ in range(rng.randint(1, 3)):
                item += 1
                product = rng.randint(1, products)
                qty = rng.randint(1, 4)
                emit("order_items", item, key, product, qty, prices[product])
                amount += qty * prices[product]
            payment = {"Completed": "Success", "Cancelled": "Failed", "Pending": "Pending"}[status]
            emit("payments", key, key, rng.choice(METHODS), payment, str(amount))
            if status != "Cancelled":
                delivered = str(day + timedelta(days=rng.randint(2, 8))) if status == "Completed" else None
                emit("shipments", key, key, str(day + timedelta(days=5)), delivered)
        emit("customers", 1, "Duplicate", "buyer1@example.in", *LOCATIONS[0])
        emit("customers", customers + 1, "", "missing@example.in", *LOCATIONS[0])
        emit("customers", customers + 2, "Invalid Email", "invalid", *LOCATIONS[0])
        emit("products", products + 1, 1, "Invalid Price", -1)
        emit("orders", orders + 1, 1, "2025-02-30", "Pending")
        emit("orders", orders + 2, customers + 99, "2025-06-01", "Completed")
        emit("categories", len(GOODS) + 1, "  office   supplies  ")
