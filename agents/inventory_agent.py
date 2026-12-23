from tools.database import get_connection


CATEGORY_NAMES = {
    "cosmetic": "آرایشی",
    "hygiene": "بهداشتی",
    "food": "خوراکی",
}

LOW_STOCK_THRESHOLD = 5


def get_inventory_products(category=None):
    """
    Retrieve inventory information from the database.
    Includes active and inactive products.
    """

    connection = get_connection()

    try:
        cursor = connection.cursor()

        query = """
            SELECT
                product_id,
                name,
                category,
                brand,
                price,
                stock_quantity,
                is_active
            FROM products
        """

        parameters = []

        if category:
            query += " WHERE category = ?"
            parameters.append(category)

        query += " ORDER BY product_id"

        cursor.execute(query, parameters)

        return [
            dict(row)
            for row in cursor.fetchall()
        ]

    finally:
        connection.close()


def inventory_agent(category=None):
    """
    Inventory employee agent.

    Responsibilities:
    - Report product stock.
    - Identify low-stock products.
    - Identify out-of-stock products.
    - Organize inventory by category.
    """

    if category is not None and category not in CATEGORY_NAMES:
        return "دسته‌بندی موردنظر معتبر نیست."

    products = get_inventory_products(category)

    if not products:
        return "محصولی برای بررسی موجودی پیدا نشد."

    result = []

    result.append("گزارش موجودی انبار")

    if category:
        result.append(
            f"دسته‌بندی: {CATEGORY_NAMES[category]}"
        )

    result.append("")

    for product in products:
        stock = product["stock_quantity"]

        if stock == 0:
            status = "ناموجود"
        elif stock <= LOW_STOCK_THRESHOLD:
            status = "موجودی کم"
        else:
            status = "موجود"

        result.append(f"نام محصول: {product['name']}")
        result.append(
            f"دسته‌بندی: "
            f"{CATEGORY_NAMES.get(product['category'], product['category'])}"
        )
        result.append(f"موجودی: {stock} عدد")
        result.append(f"وضعیت انبار: {status}")

        if not product["is_active"]:
            result.append("وضعیت محصول: غیرفعال")

        result.append("")

    return "\n".join(result)


def get_low_stock_products():
    """
    Return active products with low or zero stock.
    """

    products = get_inventory_products()

    return [
        product
        for product in products
        if product["is_active"]
        and product["stock_quantity"] <= LOW_STOCK_THRESHOLD
    ]


def get_out_of_stock_products():
    """
    Return active products with zero stock.
    """

    products = get_inventory_products()

    return [
        product
        for product in products
        if product["is_active"]
        and product["stock_quantity"] == 0
    ]