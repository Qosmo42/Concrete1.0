
from tools.database import get_connection


def create_order(customer_name, customer_phone, items):
    """
    Create an order with multiple products.

    Each item must contain:
        product_id
        quantity
    """

    if not customer_name or not customer_phone:
        raise ValueError("Customer information is required.")

    if not items:
        raise ValueError("Order must contain at least one product.")

    connection = get_connection()

    try:
        normalized_items = {}

        # Validate and combine duplicate product IDs
        for item in items:
            product_id = item.get("product_id")
            quantity = item.get("quantity")

            if (
                isinstance(product_id, bool)
                or not isinstance(product_id, int)
                or product_id <= 0
            ):
                raise ValueError("Invalid product ID.")

            if (
                isinstance(quantity, bool)
                or not isinstance(quantity, int)
                or quantity <= 0
            ):
                raise ValueError("Invalid product quantity.")

            normalized_items[product_id] = (
                normalized_items.get(product_id, 0) + quantity
            )

        order_items = []
        total_amount = 0

        # Check products and inventory
        for product_id, quantity in normalized_items.items():

            product = connection.execute(
                """
                SELECT
                    product_id,
                    name,
                    price,
                    stock_quantity
                FROM products
                WHERE product_id = ?
                AND is_active = 1
                """,
                (product_id,)
            ).fetchone()

            if not product:
                raise ValueError(
                    f"Product {product_id} does not exist."
                )

            if product["stock_quantity"] < quantity:
                raise ValueError(
                    f"Insufficient stock for {product['name']}."
                )

            unit_price = product["price"]
            subtotal = unit_price * quantity

            total_amount += subtotal

            order_items.append({
                "product_id": product_id,
                "product_name": product["name"],
                "quantity": quantity,
                "unit_price": unit_price,
                "subtotal": subtotal
            })

        # Create the main order
        cursor = connection.execute(
            """
            INSERT INTO orders (
                customer_name,
                customer_phone,
                total_amount
            )
            VALUES (?, ?, ?)
            """,
            (
                customer_name,
                customer_phone,
                total_amount
            )
        )

        order_id = cursor.lastrowid

        # Register order items and update inventory
        for item in order_items:

            connection.execute(
                """
                INSERT INTO order_items (
                    order_id,
                    product_id,
                    product_name,
                    quantity,
                    unit_price,
                    subtotal
                )
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    order_id,
                    item["product_id"],
                    item["product_name"],
                    item["quantity"],
                    item["unit_price"],
                    item["subtotal"]
                )
            )

            connection.execute(
                """
                UPDATE products
                SET stock_quantity = stock_quantity - ?
                WHERE product_id = ?
                """,
                (
                    item["quantity"],
                    item["product_id"]
                )
            )

        # Create shipment record
        connection.execute(
            """
            INSERT INTO shipments (
                order_id,
                shipment_status
            )
            VALUES (?, 'preparing')
            """,
            (order_id,)
        )

        connection.commit()

        return {
            "order_id": order_id,
            "customer_name": customer_name,
            "total_amount": total_amount,
            "payment_status": "pending",
            "order_status": "registered",
            "items": order_items
        }

    except Exception:
        connection.rollback()
        raise

    finally:
        connection.close()

def get_order_details(order_id):
    """
    Retrieve complete order information,
    including items and shipment details.
    """

    if (
        isinstance(order_id, bool)
        or not isinstance(order_id, int)
        or order_id <= 0
    ):
        raise ValueError("Invalid order ID.")

    connection = get_connection()

    try:
        order = connection.execute(
            """
            SELECT
                order_id,
                customer_name,
                customer_phone,
                total_amount,
                payment_status,
                order_status,
                created_at
            FROM orders
            WHERE order_id = ?
            """,
            (order_id,)
        ).fetchone()

        if not order:
            return None

        items = connection.execute(
            """
            SELECT
                product_id,
                product_name,
                quantity,
                unit_price,
                subtotal
            FROM order_items
            WHERE order_id = ?
            """,
            (order_id,)
        ).fetchall()

        shipment = connection.execute(
            """
            SELECT
                tracking_code,
                carrier,
                shipment_status,
                shipped_at,
                delivered_at
            FROM shipments
            WHERE order_id = ?
            """,
            (order_id,)
        ).fetchone()

        return {
            "order_id": order["order_id"],
            "customer_name": order["customer_name"],
            "customer_phone": order["customer_phone"],
            "total_amount": order["total_amount"],
            "payment_status": order["payment_status"],
            "order_status": order["order_status"],
            "created_at": order["created_at"],
            "items": [
                dict(item) for item in items
            ],
            "shipment": (
                dict(shipment) if shipment else None
            )
        }

    finally:
        connection.close()

def track_shipment(tracking_code):
    """
    Retrieve shipment information using tracking code.
    """

    if not isinstance(tracking_code, str) or not tracking_code.strip():
        raise ValueError("Invalid tracking code.")

    connection = get_connection()

    try:
        shipment = connection.execute(
            """
            SELECT
                s.shipment_id,
                s.order_id,
                s.tracking_code,
                s.carrier,
                s.shipment_status,
                s.shipped_at,
                s.delivered_at,
                o.order_status
            FROM shipments AS s
            INNER JOIN orders AS o
                ON s.order_id = o.order_id
            WHERE s.tracking_code = ?
            """,
            (tracking_code.strip(),)
        ).fetchone()

        return dict(shipment) if shipment else None

    finally:
        connection.close()
