"""Merge the raw sales, items and restaurants data into one dataset.

Joins:
    sales.item_id   -> items.id
    items.store_id  -> restaurants.id

Output: data/merged/merged_sales.csv
"""
from pathlib import Path

import pandas as pd

BASE_DIR = Path(__file__).resolve().parent
RAW_DIR = BASE_DIR / "data" / "raw"
MERGED_DIR = BASE_DIR / "data" / "merged"
OUTPUT_FILE = MERGED_DIR / "merged_sales.csv"


def load_raw_data():
    sales = pd.read_csv(RAW_DIR / "sales.csv", parse_dates=["date"])
    items = pd.read_csv(RAW_DIR / "items.csv")
    restaurants = pd.read_csv(RAW_DIR / "resturants.csv")  # filename as given in raw data
    return sales, items, restaurants


def merge_data(sales, items, restaurants):
    items = items.rename(columns={"id": "item_id", "name": "item_name"})
    restaurants = restaurants.rename(columns={"id": "store_id", "name": "store_name"})

    merged = sales.merge(items, on="item_id", how="left", validate="many_to_one")
    merged = merged.merge(restaurants, on="store_id", how="left", validate="many_to_one")

    missing_items = merged["item_name"].isna().sum()
    missing_stores = merged["store_name"].isna().sum()
    if missing_items or missing_stores:
        print(f"Warning: {missing_items} rows with no matching item, "
              f"{missing_stores} rows with no matching store.")

    columns = ["date", "store_id", "store_name", "item_id", "item_name",
               "kcal", "cost", "price", "item_count"]
    return merged[columns].sort_values(["date", "store_id", "item_id"]).reset_index(drop=True)


def main():
    sales, items, restaurants = load_raw_data()
    merged = merge_data(sales, items, restaurants)

    MERGED_DIR.mkdir(parents=True, exist_ok=True)
    merged.to_csv(OUTPUT_FILE, index=False)

    print(f"Sales rows: {len(sales):,} | Merged rows: {len(merged):,}")
    print(f"Saved merged data to {OUTPUT_FILE}")


if __name__ == "__main__":
    main()
