# Q25: Sales Data Analysis.
# Read an e-commerce sales CSV file, calculate total revenue,
# identify top-selling products and export the analysis to JSON.

import csv
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SALES_FILE = ROOT / "sales.csv"
OUTPUT_FILE = ROOT / "sales_analysis.json"

product_totals = {}
total_revenue = 0.0

# Read each sales transaction from the CSV file
with open(SALES_FILE, "r", newline="", encoding="utf-8") as csv_file:
    reader = csv.DictReader(csv_file)
    for sale in reader:
        quantity = int(sale["Quantity"])
        unit_price = float(sale["Unit_Price"])
        line_revenue = quantity * unit_price
        total_revenue += line_revenue

        product_id = sale["Product_ID"]
        if product_id not in product_totals:
            product_totals[product_id] = {
                "Product_ID": product_id,
                "Product_Name": sale["Product_Name"],
                "Quantity_Sold": 0,
                "Revenue": 0.0,
            }
        product_totals[product_id]["Quantity_Sold"] += quantity
        product_totals[product_id]["Revenue"] += line_revenue

# Rank products by quantity sold, then by product ID
ranked_products = sorted(
    product_totals.values(),
    key=lambda product: (-product["Quantity_Sold"], product["Product_ID"]),
)
top_selling = ranked_products[:3]

analysis = {
    "Total_Revenue": round(total_revenue, 2),
    "Top_Selling_Products": top_selling,
    "Products": ranked_products,
}

with open(OUTPUT_FILE, "w", encoding="utf-8") as json_file:
    json.dump(analysis, json_file, indent=2)

print("===== Sales Data Analysis =====\n")
print(f"Total revenue: Rs {total_revenue:,.2f}\n")
print("Top-selling products:")
print("-" * 60)
print(f"{'Product_ID':<12}{'Product_Name':<22}{'Qty Sold':<10}{'Revenue'}")
for product in top_selling:
    print(
        f"{product['Product_ID']:<12}{product['Product_Name']:<22}"
        f"{product['Quantity_Sold']:<10}{product['Revenue']:.2f}"
    )

print(f"\nFull analysis exported to {OUTPUT_FILE.name}.")
