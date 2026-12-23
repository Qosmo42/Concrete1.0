
import sqlite3
import pytest

from config import settings
from tools import database
from tools.database import initialize_database, add_product

from tools.order_tools import (
    create_order,
    get_order_details,
    track_shipment
)

@pytest.fixture
def test_database(tmp_path, monkeypatch):
    """Create an isolated database for order tests."""

    test_db_path = tmp_path / "test_orders.db"

    monkeypatch.setattr(
        settings,
        "DATABASE_PATH",
        test_db_path
    )

    monkeypatch.setattr(
        database,
        "DATABASE_PATH",
        test_db_path
    )

    initialize_database()

    product_1_id = add_product(
        name="محصول آزمایشی اول",
        category="cosmetic",
        price=100000,
        stock_quantity=10
    )

    product_2_id = add_product(
        name="محصول آزمایشی دوم",
        category="hygiene",
        price=50000,
        stock_quantity=5
    )

    return {
        "product_1_id": product_1_id,
        "product_2_id": product_2_id
    }


def test_create_single_product_order(test_database):
    result = create_order(
        customer_name="Ali",
        customer_phone="09120000000",
        items=[
            {
                "product_id": test_database["product_1_id"],
                "quantity": 2
            }
        ]
    )

    assert result["order_id"] > 0
    assert result["total_amount"] == 200000
    assert result["payment_status"] == "pending"

    products = database.get_products()

    product = next(
        p for p in products
        if p["product_id"] == test_database["product_1_id"]
    )

    assert product["stock_quantity"] == 8


def test_create_multiple_product_order(test_database):
    result = create_order(
        customer_name="Reza",
        customer_phone="09121111111",
        items=[
            {
                "product_id": test_database["product_1_id"],
                "quantity": 2
            },
            {
                "product_id": test_database["product_2_id"],
                "quantity": 3
            }
        ]
    )

    assert result["total_amount"] == 350000
    assert len(result["items"]) == 2

    products = database.get_products()

    stocks = {
        p["product_id"]: p["stock_quantity"]
        for p in products
    }

    assert stocks[test_database["product_1_id"]] == 8
    assert stocks[test_database["product_2_id"]] == 2


def test_insufficient_stock(test_database):
    with pytest.raises(ValueError, match="Insufficient stock"):
        create_order(
            customer_name="Ali",
            customer_phone="09120000000",
            items=[
                {
                    "product_id": test_database["product_1_id"],
                    "quantity": 100
                }
            ]
        )

    connection = database.get_connection()

    try:
        count = connection.execute(
            "SELECT COUNT(*) FROM orders"
        ).fetchone()[0]

        assert count == 0

    finally:
        connection.close()


def test_invalid_product_id(test_database):
    with pytest.raises(ValueError, match="does not exist"):
        create_order(
            customer_name="Ali",
            customer_phone="09120000000",
            items=[
                {
                    "product_id": 99999,
                    "quantity": 1
                }
            ]
        )


def test_order_rollback_on_shipment_failure(test_database):
    connection = database.get_connection()

    try:
        connection.execute("""
            CREATE TRIGGER prevent_shipment_insert
            BEFORE INSERT ON shipments
            BEGIN
                SELECT RAISE(ABORT, 'Shipment creation failed');
            END
        """)

        connection.commit()

    finally:
        connection.close()

    with pytest.raises(sqlite3.IntegrityError):
        create_order(
            customer_name="Ali",
            customer_phone="09120000000",
            items=[
                {
                    "product_id": test_database["product_1_id"],
                    "quantity": 2
                }
            ]
        )

    connection = database.get_connection()

    try:
        order_count = connection.execute(
            "SELECT COUNT(*) FROM orders"
        ).fetchone()[0]

        product = connection.execute(
            """
            SELECT stock_quantity
            FROM products
            WHERE product_id = ?
            """,
            (test_database["product_1_id"],)
        ).fetchone()

        assert order_count == 0
        assert product["stock_quantity"] == 10

    finally:
        connection.close()

def test_get_order_details(test_database):
    created_order = create_order(
        customer_name="Ali",
        customer_phone="09120000000",
        items=[
            {
                "product_id": test_database["product_1_id"],
                "quantity": 2
            },
            {
                "product_id": test_database["product_2_id"],
                "quantity": 1
            }
        ]
    )

    result = get_order_details(created_order["order_id"])

    assert result is not None
    assert result["order_id"] == created_order["order_id"]
    assert result["customer_name"] == "Ali"
    assert result["customer_phone"] == "09120000000"
    assert result["total_amount"] == 250000
    assert result["payment_status"] == "pending"
    assert result["order_status"] == "registered"

    assert len(result["items"]) == 2
    assert result["shipment"] is not None
    assert result["shipment"]["shipment_status"] == "preparing"


def test_get_order_details_not_found(test_database):
    result = get_order_details(99999)

    assert result is None


def test_get_order_details_without_shipment(test_database):
    created_order = create_order(
        customer_name="Reza",
        customer_phone="09121111111",
        items=[
            {
                "product_id": test_database["product_1_id"],
                "quantity": 1
            }
        ]
    )

    connection = database.get_connection()

    try:
        connection.execute(
            "DELETE FROM shipments WHERE order_id = ?",
            (created_order["order_id"],)
        )
        connection.commit()
    finally:
        connection.close()

    result = get_order_details(created_order["order_id"])

    assert result is not None
    assert result["order_id"] == created_order["order_id"]
    assert result["shipment"] is None


def test_track_shipment(test_database):
    created_order = create_order(
        customer_name="Ali",
        customer_phone="09120000000",
        items=[
            {
                "product_id": test_database["product_1_id"],
                "quantity": 2
            }
        ]
    )

    connection = database.get_connection()

    try:
        connection.execute(
            """
            UPDATE shipments
            SET
                tracking_code = 'TRK-1001',
                carrier = 'Test Express',
                shipment_status = 'in_transit',
                shipped_at = '2026-12-18 10:00:00'
            WHERE order_id = ?
            """,
            (created_order["order_id"],)
        )
        connection.commit()

    finally:
        connection.close()

    result = track_shipment("TRK-1001")

    assert result is not None
    assert result["order_id"] == created_order["order_id"]
    assert result["tracking_code"] == "TRK-1001"
    assert result["carrier"] == "Test Express"
    assert result["shipment_status"] == "in_transit"
    assert result["order_status"] == "registered"


def test_track_shipment_not_found(test_database):
    result = track_shipment("TRK-9999")

    assert result is None


@pytest.mark.parametrize(
    "tracking_code",
    ["", "   ", None, 123]
)
def test_track_shipment_invalid_code(test_database, tracking_code):
    with pytest.raises(ValueError, match="Invalid tracking code"):
        track_shipment(tracking_code)
