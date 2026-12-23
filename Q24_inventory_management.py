# Q24: E-commerce Inventory Management using CSV and JSON.
# Calculates total inventory value, identifies low-stock products
# and generates product reports.

import csv
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CSV_FILE = ROOT / "products.csv"
JSON_FILE = ROOT / "products.json"
REPORT_FILE = ROOT / "inventory_report.json"
LOW_STOCK_LIMIT = 10


def load_products_from_csv():
    products = []
    with open(CSV_FILE, "r", newline="", encoding="utf-8") as csv_file:
        reader = csv.DictReader(csv_file)
        for product in reader:
            products.append(
                {
                    "Product_ID": product["Product_ID"],
                    "Product_Name": product["Product_Name"],
                    "Category": product["Category"],
                    "Price": float(product["Price"]),
                    "Stock": int(product["Stock"]),
                }
            )
    return products


def save_products_json(products):
    with open(JSON_FILE, "w", encoding="utf-8") as json_file:
        json.dump(products, json_file, indent=2)


def display_products(products):
    print(f"{'Product_ID':<12}{'Product_Name':<22}{'Category':<14}{'Price':<10}{'Stock'}")
    for product in products:
        print(
            f"{product['Product_ID']:<12}{product['Product_Name']:<22}"
            f"{product['Category']:<14}{product['Price']:<10}{product['Stock']}"
        )


def inventory_value(products):
    return sum(product["Price"] * product["Stock"] for product in products)


def low_stock_products(products, threshold=LOW_STOCK_LIMIT):
    return [product for product in products if product["Stock"] <= threshold]


def generate_report(products):
    report = {
        "Product_Count": len(products),
        "Total_Inventory_Value": round(inventory_value(products), 2),
        "Low_Stock_Threshold": LOW_STOCK_LIMIT,
        "Low_Stock_Products": low_stock_products(products),
        "Products": products,
    }
    with open(REPORT_FILE, "w", encoding="utf-8") as json_file:
        json.dump(report, json_file, indent=2)
    return report


def run_demo():
    products = load_products_from_csv()
    save_products_json(products)

    print("===== E-commerce Inventory Management =====\n")
    print("All products (loaded from CSV and saved to JSON):")
    display_products(products)

    total_value = inventory_value(products)
    print(f"\nTotal inventory value: Rs {total_value:,.2f}")

    low_stock = low_stock_products(products)
    print(f"\nLow-stock products (stock <= {LOW_STOCK_LIMIT}):")
    display_products(low_stock)

    report = generate_report(products)
    print(f"\nProduct report saved to {REPORT_FILE.name}.")
    print(f"Products in report : {report['Product_Count']}")
    print(f"Inventory value    : Rs {report['Total_Inventory_Value']:,.2f}")
    print(f"Low-stock count    : {len(report['Low_Stock_Products'])}")


def run_menu():
    products = load_products_from_csv()
    save_products_json(products)

    while True:
        print("\n===== Inventory Management System =====")
        print("1. Display all products")
        print("2. Calculate total inventory value")
        print("3. Show low-stock products")
        print("4. Generate product report")
        print("5. Exit")
        choice = input("Enter your choice: ").strip()

        if choice == "1":
            display_products(products)
        elif choice == "2":
            print(f"Total inventory value: Rs {inventory_value(products):,.2f}")
        elif choice == "3":
            display_products(low_stock_products(products))
        elif choice == "4":
            report = generate_report(products)
            print(f"Report written to {REPORT_FILE.name}.")
            print(json.dumps(report, indent=2))
        elif choice == "5":
            print("Exiting Inventory Management System.")
            break
        else:
            print("Invalid choice.")


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--demo":
        run_demo()
    else:
        run_menu()
