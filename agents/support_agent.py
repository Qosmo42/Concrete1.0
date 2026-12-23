
from tools.order_tools import get_order_details


def normalize_phone(phone):
    """Normalize phone numbers for comparison."""

    if not isinstance(phone, str):
        return ""

    digits = phone.translate(
        str.maketrans(
            "۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩",
            "01234567890123456789"
        )
    )

    digits = "".join(
        character for character in digits
        if character.isdigit()
    )

    if digits.startswith("0098"):
        digits = "0" + digits[4:]
    elif digits.startswith("98") and len(digits) == 12:
        digits = "0" + digits[2:]

    return digits


def support_agent(order_id, customer_phone):
    """
    Retrieve order information after basic customer verification.
    """

    if isinstance(order_id, bool):
        return "شماره سفارش معتبر نیست."

    if isinstance(order_id, int):
        pass
    elif isinstance(order_id, str) and order_id.strip().isdecimal():
        order_id = int(order_id.strip())
    else:
        return "شماره سفارش معتبر نیست."

    if order_id <= 0:
        return "شماره سفارش معتبر نیست."

    if not normalize_phone(customer_phone):
        return "شماره تلفن معتبر نیست."

    order = get_order_details(order_id)

    if order is None:
        return "سفارشی با این شماره پیدا نشد."

    stored_phone = normalize_phone(order["customer_phone"])
    provided_phone = normalize_phone(customer_phone)

    if stored_phone != provided_phone:
        return (
            "اطلاعات واردشده با اطلاعات سفارش مطابقت ندارد. "
            "لطفاً شماره تلفن ثبت‌شده هنگام سفارش را بررسی کنید."
        )

    payment_statuses = {
        "pending": "در انتظار پرداخت",
        "paid": "پرداخت‌شده",
        "failed": "پرداخت ناموفق",
        "refunded": "مبلغ بازپرداخت شده"
    }

    order_statuses = {
        "registered": "ثبت‌شده",
        "processing": "در حال پردازش",
        "shipped": "ارسال‌شده",
        "delivered": "تحویل‌شده",
        "cancelled": "لغوشده"
    }

    shipment_statuses = {
        "preparing": "در حال آماده‌سازی",
        "shipped": "ارسال‌شده",
        "in_transit": "در مسیر ارسال",
        "delivered": "تحویل‌شده",
        "exception": "دارای مشکل در ارسال"
    }

    response = [
        f"جزئیات سفارش شماره {order['order_id']}",
        f"نام مشتری: {order['customer_name']}",
        f"مبلغ کل: {order['total_amount']:,.0f}",
        (
            "وضعیت پرداخت: "
            + payment_statuses.get(
                order["payment_status"],
                order["payment_status"]
            )
        ),
        (
            "وضعیت سفارش: "
            + order_statuses.get(
                order["order_status"],
                order["order_status"]
            )
        ),
        "",
        "اقلام سفارش:"
    ]

    for item in order["items"]:
        response.append(
            f"- {item['product_name']} | "
            f"تعداد: {item['quantity']} | "
            f"مبلغ: {item['subtotal']:,.0f}"
        )

    shipment = order["shipment"]

    response.append("")
    response.append("وضعیت ارسال:")

    if shipment is None:
        response.append("اطلاعات ارسال ثبت نشده است.")
    else:
        response.append(
            shipment_statuses.get(
                shipment["shipment_status"],
                shipment["shipment_status"]
            )
        )

        if shipment["tracking_code"]:
            response.append(
                f"کد رهگیری: {shipment['tracking_code']}"
            )
        else:
            response.append("کد رهگیری هنوز ثبت نشده است.")

        if shipment["carrier"]:
            response.append(
                f"شرکت حمل‌ونقل: {shipment['carrier']}"
            )

    return "\n".join(response)
