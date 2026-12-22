# Name: Rajesh Rauta
# Roll No: RU-25-11107
# Unit: 2
# Question: 2.1 - Modular Retail Inventory & Billing System
# (needs billing_utils.py in the same folder)
import math
from datetime import datetime

import billing_utils as bu

inventory = {
    "P101": {"name": "Laptop", "category": "Electronics", "price": 45000, "stock": 5},
    "P102": {"name": "Headphones", "category": "Electronics", "price": 1500, "stock": 20},
    "P103": {"name": "Notebook", "category": "Stationery", "price": 60, "stock": 100},
    "P104": {"name": "Pen Pack", "category": "Stationery", "price": 120, "stock": 50},
    "P105": {"name": "Rice 5kg", "category": "Grocery", "price": 350, "stock": 30},
    "P106": {"name": "T-Shirt", "category": "Clothing", "price": 499, "stock": 40},
}
promo_categories = {"Stationery", "Clothing"}      # promotional set
cart = []

while True:
    print("\n1. View inventory  2. Add to cart  3. View cart  4. Checkout  5. Exit")
    ch = input("Choice: ").strip()
    if ch == "1":
        bu.show_inventory(inventory)
    elif ch == "2":
        code = input("Product code: ").strip().upper()
        try:
            qty = int(input("Quantity: "))
        except ValueError:
            print("Quantity must be a number.")
            continue
        print(bu.add_to_cart(inventory, cart, code, qty))
    elif ch == "3":
        if not cart:
            print("Cart is empty.")
        for i in cart:
            print(f"{i['name']} x {i['qty']} @ {i['price']}")
    elif ch == "4":
        if not cart:
            print("Cart is empty.")
            continue
        purchased = {i["category"] for i in cart}              # unique categories (set)
        print("\nCategories purchased:", sorted(purchased))
        print("Promo categories bought:", sorted(purchased & promo_categories) or "None")
        print("Promo categories missed:", sorted(promo_categories - purchased) or "None")
        bu.print_invoice(cart, datetime.now().strftime("%d-%m-%Y %H:%M:%S"))
        cart.clear()
    elif ch == "5":
        print("Thank you!")
        break
    else:
        print("Invalid choice.")
