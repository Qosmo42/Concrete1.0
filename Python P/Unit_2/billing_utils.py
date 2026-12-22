# Name: Rajesh Rauta
# Roll No: RU-25-11107
# Unit: 2
# Question: 2.1 - Helper module (billing_utils.py)
import math

GST_RATE = 18  # percent


def discount_rate(subtotal):
    """Tiered discount: >=5000 -> 10%, >=2000 -> 5%, else 0%."""
    if subtotal >= 5000:
        return 10
    if subtotal >= 2000:
        return 5
    return 0


def show_inventory(inventory):
    print(f"\n{'Code':<6}{'Name':<14}{'Category':<12}{'Price':>8}{'Stock':>7}")
    for code, it in inventory.items():
        print(f"{code:<6}{it['name']:<14}{it['category']:<12}{it['price']:>8}{it['stock']:>7}")


def add_to_cart(inventory, cart, code, qty):
    if code not in inventory:
        return "Invalid product code."
    if qty <= 0:
        return "Quantity must be positive."
    item = inventory[code]
    if qty > item["stock"]:
        return f"Only {item['stock']} left in stock."
    item["stock"] -= qty
    cart.append({"code": code, "name": item["name"], "category": item["category"],
                 "price": item["price"], "qty": qty})
    return "Added to cart."


def print_invoice(cart, timestamp):
    subtotal = sum(i["price"] * i["qty"] for i in cart)
    rate = discount_rate(subtotal)
    discount = subtotal * rate / 100
    taxable = subtotal - discount
    gst = taxable * GST_RATE / 100
    grand = taxable + gst
    final = math.ceil(grand)                      # rounded up to next rupee
    print("\n" + "=" * 46)
    print("                 INVOICE")
    print("Date/Time:", timestamp)
    print("=" * 46)
    print(f"{'Item':<14}{'Qty':>5}{'Price':>10}{'Amount':>12}")
    for i in cart:
        print(f"{i['name']:<14}{i['qty']:>5}{i['price']:>10}{i['price'] * i['qty']:>12.2f}")
    print("-" * 46)
    print(f"{'Subtotal':<30}{subtotal:>16.2f}")
    print(f"{'Discount (' + str(rate) + '%)':<30}{-discount:>16.2f}")
    print(f"{'GST (' + str(GST_RATE) + '%)':<30}{gst:>16.2f}")
    print(f"{'TOTAL PAYABLE':<30}{final:>16.2f}")
    print("=" * 46)
