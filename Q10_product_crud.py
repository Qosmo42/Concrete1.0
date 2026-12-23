# Q10: Add, search, update and delete product records in a JSON file.

import json
import sys
from pathlib import Path

FILE_NAME = Path(__file__).resolve().parent / "products.json"


def load_products():
    """Read product records from the JSON file."""
    with open(FILE_NAME, "r", encoding="utf-8") as json_file:
        return json.load(json_file)


def save_products(products):
    """Write product records back to the JSON file."""
    with open(FILE_NAME, "w", encoding="utf-8") as json_file:
        json.dump(products, json_file, indent=2)


def display_products(products):
    if not products:
        print("No products found.")
        return
    print(f"{'Product_ID':<12}{'Product_Name':<22}{'Category':<14}{'Price':<10}{'Stock'}")
    for product in products:
        print(
            f"{product['Product_ID']:<12}{product['Product_Name']:<22}"
            f"{product['Category']:<14}{product['Price']:<10}{product['Stock']}"
        )


def find_product(products, product_id):
    for product in products:
        if product["Product_ID"].upper() == product_id.upper():
            return product
    return None


def add_product(product):
    products = load_products()
    if find_product(products, product["Product_ID"]):
        print(f"Product {product['Product_ID']} already exists.")
        return
    products.append(product)
    save_products(products)
    print(f"Added product {product['Product_ID']}.")


def search_product(product_id):
    product = find_product(load_products(), product_id)
    if product:
        print("Product found:")
        display_products([product])
    else:
        print(f"Product {product_id} was not found.")


def update_product(product_id, field, value):
    products = load_products()
    product = find_product(products, product_id)
    if product is None:
        print(f"Product {product_id} was not found.")
        return
    if field == "Price":
        product[field] = float(value)
    elif field == "Stock":
        product[field] = int(value)
    else:
        product[field] = value
    save_products(products)
    print(f"Updated {field} of product {product_id}.")


def delete_product(product_id):
    products = load_products()
    remaining = [
        product for product in products if product["Product_ID"].upper() != product_id.upper()
    ]
    if len(remaining) == len(products):
        print(f"Product {product_id} was not found.")
        return
    save_products(remaining)
    print(f"Deleted product {product_id}.")


def run_demo():
    print("Current products:")
    display_products(load_products())

    print("\nAdding product P1011...")
    add_product(
        {
            "Product_ID": "P1011",
            "Product_Name": "Wireless Headset",
            "Category": "Electronics",
            "Price": 2199,
            "Stock": 9,
        }
    )

    print("\nSearching for P1011...")
    search_product("P1011")

    print("\nUpdating stock of P1011 to 14...")
    update_product("P1011", "Stock", 14)
    search_product("P1011")

    print("\nDeleting product P1011...")
    delete_product("P1011")

    print("\nProducts after delete:")
    display_products(load_products())


def run_menu():
    while True:
        print("\n===== Product JSON Manager =====")
        print("1. Display all products")
        print("2. Add a product")
        print("3. Search a product")
        print("4. Update a product")
        print("5. Delete a product")
        print("6. Exit")
        choice = input("Enter your choice: ").strip()

        if choice == "1":
            display_products(load_products())
        elif choice == "2":
            product = {
                "Product_ID": input("Product ID: ").strip(),
                "Product_Name": input("Product Name: ").strip(),
                "Category": input("Category: ").strip(),
                "Price": float(input("Price: ").strip()),
                "Stock": int(input("Stock: ").strip()),
            }
            add_product(product)
        elif choice == "3":
            search_product(input("Enter Product_ID: ").strip())
        elif choice == "4":
            product_id = input("Enter Product_ID: ").strip()
            print("Fields: Product_Name, Category, Price, Stock")
            field = input("Enter field to update: ").strip()
            if field not in {"Product_Name", "Category", "Price", "Stock"}:
                print("Invalid field.")
                continue
            value = input(f"Enter new value for {field}: ").strip()
            update_product(product_id, field, value)
        elif choice == "5":
            delete_product(input("Enter Product_ID to delete: ").strip())
        elif choice == "6":
            print("Exiting.")
            break
        else:
            print("Invalid choice.")


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--demo":
        run_demo()
    else:
        run_menu()
