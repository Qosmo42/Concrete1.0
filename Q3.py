
order_amount = float(input("Enter the order amount in rupees: "))
membership_status = input("Are you a member? (yes/no): ").strip().lower()
if order_amount < 0 or order_amount > 100000:
    print("Eligibility status: Invalid order amount.")
else:
    discount_percentage = 0
    if order_amount >= 5000:
        discount_percentage = 15
    elif order_amount >= 2000 and membership_status == "yes":
        discount_percentage = 10

    discount_amount = order_amount * discount_percentage / 100
    final_payable_amount = order_amount - discount_amount

    print(f"Original amount: Rs. {order_amount:.2f}")
    print(f"Discount percentage: {discount_percentage}%")
    print(f"Discount amount: Rs. {discount_amount:.2f}")
    print(f"Final payable amount: Rs. {final_payable_amount:.2f}")

    if discount_percentage > 0:
        print("Eligibility status: Eligible for a discount.")
    else:
        print("Eligibility status: Not eligible for a discount.")
