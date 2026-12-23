# Q9: Create products.json with at least 10 products and display
# products costing more than Rs 1,000.

import json
from pathlib import Path

FILE_NAME = Path(__file__).resolve().parent / "products.json"

products = [
    {"Product_ID": "P1001", "Product_Name": "Wireless Mouse", "Category": "Electronics", "Price": 850, "Stock": 24},
    {"Product_ID": "P1002", "Product_Name": "Mechanical Keyboard", "Category": "Electronics", "Price": 2499, "Stock": 12},
    {"Product_ID": "P1003", "Product_Name": "Desk Lamp", "Category": "Home", "Price": 1199, "Stock": 8},
    {"Product_ID": "P1004", "Product_Name": "Water Bottle", "Category": "Accessories", "Price": 499, "Stock": 40},
    {"Product_ID": "P1005", "Product_Name": "USB-C Hub", "Category": "Electronics", "Price": 1899, "Stock": 6},
    {"Product_ID": "P1006", "Product_Name": "Notebook Set", "Category": "Stationery", "Price": 299, "Stock": 55},
    {"Product_ID": "P1007", "Product_Name": "Office Chair", "Category": "Furniture", "Price": 7499, "Stock": 4},
    {"Product_ID": "P1008", "Product_Name": "Portable SSD", "Category": "Electronics", "Price": 5999, "Stock": 10},
    {"Product_ID": "P1009", "Product_Name": "Coffee Maker", "Category": "Home", "Price": 3299, "Stock": 7},
    {"Product_ID": "P1010", "Product_Name": "Backpack", "Category": "Accessories", "Price": 1599, "Stock": 15},
]

# Create the JSON file
with open(FILE_NAME, "w", encoding="utf-8") as json_file:
    json.dump(products, json_file, indent=2)

print(f"Created {FILE_NAME.name} with {len(products)} products.\n")

# Read the JSON file and filter expensive products
with open(FILE_NAME, "r", encoding="utf-8") as json_file:
    loaded_products = json.load(json_file)

print("Products costing more than Rs 1,000:")
print("-" * 75)
print(f"{'Product_ID':<12}{'Product_Name':<22}{'Category':<14}{'Price':<10}{'Stock'}")

for product in loaded_products:
    if product["Price"] > 1000:
        print(
            f"{product['Product_ID']:<12}{product['Product_Name']:<22}"
            f"{product['Category']:<14}{product['Price']:<10}{product['Stock']}"
        )
