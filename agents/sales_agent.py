
from tools.database import (
    search_products,
    get_products,
    get_product_details
)


def sales_agent(user_message):
    """
    Search products and generate reliable sales responses.
    """

    normalized_message = user_message.replace("؟", "").strip()

    # تشخیص درخواست نمایش همه محصولات
    all_products_keywords = [
        "چه محصولاتی دارید",
        "چه محصولاتی موجود دارید",
        "محصولات فروشگاه",
        "فهرست محصولات",
        "همه محصولات",
        "لیست محصولات",
    ]

    # تشخیص دسته‌بندی محصول
    categories = {
        "cosmetic": [
            "آرایشی",
            "محصول آرایشی",
            "محصولات آرایشی",
        ],
        "hygiene": [
            "بهداشتی",
            "محصول بهداشتی",
            "محصولات بهداشتی",
        ],
        "food": [
            "خوراکی",
            "غذایی",
            "محصول خوراکی",
            "محصولات خوراکی",
        ],
    }

    # تشخیص درخواست جزئیات محصول
    detail_keywords = {
        "ingredients": [
            "ترکیبات",
            "مواد تشکیل دهنده",
            "مواد تشکیل‌دهنده",
        ],
        "usage_instructions": [
            "روش مصرف",
            "نحوه مصرف",
            "چطور استفاده",
        ],
        "allergens": [
            "آلرژن",
            "حساسیت زا",
            "حساسیت‌زا",
            "مواد حساسیت زا",
            "مواد حساسیت‌زا",
        ],
        "expiry_date": [
            "تاریخ انقضا",
            "تاریخ مصرف",
            "انقضا",
        ],
    }

    requested_detail = None

    for detail, keywords in detail_keywords.items():
        if any(
            keyword in normalized_message
            for keyword in keywords
        ):
            requested_detail = detail
            break

    # پاسخ به سؤالات جزئیات محصول
    if requested_detail:

        # شناسایی محصول از نام محصولات ثبت‌شده
        products = [
            product
            for product in get_products()
            if product["name"] in normalized_message
        ]

        if not products:
            return (
                "نام محصول موردنظر را متوجه نشدم. "
                "لطفاً نام محصول را دقیق‌تر بفرمایید."
            )

        if len(products) > 1:
            names = "، ".join(
                product["name"] for product in products
            )

            return (
                f"چند محصول پیدا کردم: {names}\n"
                "لطفاً نام محصول موردنظر را مشخص کنید."
            )

        product = get_product_details(products[0]["name"])

        if not product:
            return "اطلاعات محصول در دیتابیس پیدا نشد."

        detail_labels = {
            "ingredients": "ترکیبات",
            "usage_instructions": "روش مصرف",
            "allergens": "آلرژن‌ها",
            "expiry_date": "تاریخ انقضا",
        }

        detail_value = product.get(requested_detail)

        if not detail_value:
            return (
                f"اطلاعات {detail_labels[requested_detail]} "
                f"برای محصول «{product['name']}» "
                "در دیتابیس ثبت نشده است."
            )

        return (
            f"{detail_labels[requested_detail]} "
            f"محصول «{product['name']}»:\n"
            f"{detail_value}"
        )

    # تشخیص دسته‌بندی محصول
    selected_category = None

    for category, keywords in categories.items():
        if any(
            keyword in normalized_message
            for keyword in keywords
        ):
            selected_category = category
            break

    # نمایش محصولات یک دسته‌بندی مشخص
    if selected_category:
        products = get_products(category=selected_category)

        available_products = [
            product for product in products
            if product["stock_quantity"] > 0
        ]

        if not available_products:
            return "در این دسته‌بندی فعلاً محصول موجودی نداریم."

        response = "محصولات موجود این دسته‌بندی:\n"

        for product in available_products:
            response += (
                f"\n- {product['name']}"
                f" | برند: {product['brand'] or 'ثبت نشده'}"
                f" | قیمت: {product['price']:,.0f}"
                f" | موجودی: {product['stock_quantity']} عدد"
            )

        return response

    # نمایش تمام محصولات موجود
    if any(
        keyword in normalized_message
        for keyword in all_products_keywords
    ):
        products = get_products()

        available_products = [
            product for product in products
            if product["stock_quantity"] > 0
        ]

        if not available_products:
            return "در حال حاضر محصول موجودی در فروشگاه نداریم."

        response = "محصولات موجود فروشگاه:\n"

        for product in available_products:
            response += (
                f"\n- {product['name']}"
                f" | برند: {product['brand'] or 'ثبت نشده'}"
                f" | قیمت: {product['price']:,.0f}"
                f" | موجودی: {product['stock_quantity']} عدد"
            )

        return response

    # جست‌وجوی عادی محصول
    products = search_products(user_message)

    if not products:
        return (
            "متأسفانه محصولی مطابق درخواست شما در فهرست "
            "محصولات فروشگاه پیدا نکردم. "
            "می‌توانید نام محصول یا برند موردنظرتان را دقیق‌تر بفرمایید؟"
        )

    available_products = [
        product for product in products
        if product["stock_quantity"] > 0
    ]

    if not available_products:
        names = "، ".join(
            product["name"] for product in products
        )

        return (
            f"محصول {names} در فهرست فروشگاه ثبت شده، "
            "اما در حال حاضر موجودی آن صفر است."
        )

    if len(available_products) == 1:
        product = available_products[0]

        response = (
            f"بله، محصول «{product['name']}» در فروشگاه موجود است.\n"
            f"برند: {product['brand'] or 'ثبت نشده'}\n"
            f"قیمت: {product['price']:,.0f}\n"
            f"موجودی: {product['stock_quantity']} عدد"
        )

        if product["description"]:
            response += (
                f"\nتوضیحات: {product['description']}"
            )

        return response

    response = "محصولات زیر در فروشگاه موجود هستند:\n"

    for product in available_products:
        response += (
            f"\n- {product['name']}"
            f" | قیمت: {product['price']:,.0f}"
            f" | موجودی: {product['stock_quantity']} عدد"
        )

    return response
