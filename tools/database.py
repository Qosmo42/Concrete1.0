
import sqlite3

from config.settings import DATABASE_PATH


def get_connection():
    """
    Create and return a connection to the retail database.
    """

    DATABASE_PATH.parent.mkdir(
        parents=True,
        exist_ok=True
    )

    connection = sqlite3.connect(DATABASE_PATH)
    connection.row_factory = sqlite3.Row

    return connection


def initialize_database():
    """
    Create the products table if it does not already exist.
    """

    connection = get_connection()

    try:
        connection.execute("""
            CREATE TABLE IF NOT EXISTS products (
                product_id INTEGER PRIMARY KEY AUTOINCREMENT,

                name TEXT NOT NULL,
                category TEXT NOT NULL
                    CHECK (
                        category IN (
                            'cosmetic',
                            'hygiene',
                            'food'
                        )
                    ),

                brand TEXT,
                description TEXT,
                ingredients TEXT,
                usage_instructions TEXT,
                allergens TEXT,

                price REAL NOT NULL
                    CHECK (price >= 0),

                stock_quantity INTEGER NOT NULL DEFAULT 0
                    CHECK (stock_quantity >= 0),

                expiry_date TEXT,

                is_active INTEGER NOT NULL DEFAULT 1
                    CHECK (is_active IN (0, 1)),

                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            )
        """)

        
        connection.execute("""
            CREATE TABLE IF NOT EXISTS orders (
                order_id INTEGER PRIMARY KEY AUTOINCREMENT,
                customer_name TEXT NOT NULL,
                customer_phone TEXT NOT NULL,
                total_amount REAL NOT NULL CHECK (total_amount >= 0),
                payment_status TEXT NOT NULL DEFAULT 'pending'
                    CHECK (payment_status IN (
                        'pending', 'paid', 'failed', 'refunded'
                    )),
                order_status TEXT NOT NULL DEFAULT 'registered'
                    CHECK (order_status IN (
                        'registered', 'processing', 'shipped',
                        'delivered', 'cancelled'
                    )),
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            )
        """)

        connection.execute("""
            CREATE TABLE IF NOT EXISTS order_items (
                item_id INTEGER PRIMARY KEY AUTOINCREMENT,
                order_id INTEGER NOT NULL,
                product_id INTEGER NOT NULL,
                product_name TEXT NOT NULL,
                quantity INTEGER NOT NULL CHECK (quantity > 0),
                unit_price REAL NOT NULL CHECK (unit_price >= 0),
                subtotal REAL NOT NULL CHECK (subtotal >= 0),

                FOREIGN KEY (order_id)
                    REFERENCES orders(order_id),

                FOREIGN KEY (product_id)
                    REFERENCES products(product_id)
            )
        """)

        connection.execute("""
            CREATE TABLE IF NOT EXISTS shipments (
                shipment_id INTEGER PRIMARY KEY AUTOINCREMENT,
                order_id INTEGER NOT NULL UNIQUE,
                tracking_code TEXT UNIQUE,
                carrier TEXT,
                shipment_status TEXT NOT NULL DEFAULT 'preparing'
                    CHECK (shipment_status IN (
                        'preparing', 'shipped', 'in_transit',
                        'delivered', 'exception'
                    )),
                shipped_at TEXT,
                delivered_at TEXT,

                FOREIGN KEY (order_id)
                    REFERENCES orders(order_id)
            )
        """)

        
        
        connection.execute("""
            CREATE INDEX IF NOT EXISTS idx_products_category
            ON products(category)
        """)

        connection.execute("""
            CREATE INDEX IF NOT EXISTS idx_products_name
            ON products(name)
        """)

        connection.commit()

    finally:
        connection.close()

def add_product(
    name,
    category,
    price,
    brand=None,
    description=None,
    ingredients=None,
    usage_instructions=None,
    allergens=None,
    stock_quantity=0,
    expiry_date=None
):
    """
    Add a new product to the retail database.
    """

    connection = get_connection()

    try:
        cursor = connection.execute(
            """
            INSERT INTO products (
                name,
                category,
                brand,
                description,
                ingredients,
                usage_instructions,
                allergens,
                price,
                stock_quantity,
                expiry_date
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                name,
                category,
                brand,
                description,
                ingredients,
                usage_instructions,
                allergens,
                price,
                stock_quantity,
                expiry_date
            )
        )

        connection.commit()

        return cursor.lastrowid

    finally:
        connection.close()
def get_products(category=None, active_only=True):
    """
    Retrieve products from the retail database.
    """

    connection = get_connection()

    try:
        query = "SELECT * FROM products WHERE 1=1"
        parameters = []

        if category:
            query += " AND category = ?"
            parameters.append(category)

        if active_only:
            query += " AND is_active = 1"

        query += " ORDER BY product_id"

        rows = connection.execute(
            query,
            parameters
        ).fetchall()

        return [dict(row) for row in rows]

    finally:
        connection.close()
        


def search_products(search_term):
    """
    Search active products.
    All meaningful keywords must match the product name or brand.
    """

    connection = get_connection()

    try:
        stop_words = {
            "آیا", "دارید", "دارم", "میخواهم",
            "می‌خواهم", "برای", "از", "به",
            "چه", "یک", "لطفا", "لطفاً"
        }

        keywords = [
            word.strip("؟?!،,. ")
            for word in search_term.split()
            if word.strip("؟?!،,. ")
            and word.strip("؟?!،,. ") not in stop_words
        ]

        if not keywords:
            return []

        conditions = []
        parameters = []

        for keyword in keywords:
            conditions.append("(name LIKE ? OR brand LIKE ?)")
            pattern = f"%{keyword}%"
            parameters.extend([pattern, pattern])

        query = f"""
            SELECT *
            FROM products
            WHERE is_active = 1
            AND {' AND '.join(conditions)}
            ORDER BY product_id
        """

        rows = connection.execute(
            query,
            parameters
        ).fetchall()

        return [dict(row) for row in rows]

    finally:
        connection.close()
def get_product_details(product_name):
    """
    Retrieve detailed information about a product.
    """

    connection = get_connection()

    try:
        query = """
            SELECT
                product_id,
                name,
                brand,
                description,
                ingredients,
                usage_instructions,
                allergens,
                expiry_date
            FROM products
            WHERE is_active = 1
            AND name LIKE ?
            LIMIT 1
        """

        row = connection.execute(
            query,
            (f"%{product_name}%",)
        ).fetchone()

        return dict(row) if row else None

    finally:
        connection.close()