from agents.inventory_agent import (
    get_inventory_products,
    inventory_agent,
    get_low_stock_products,
    get_out_of_stock_products,
)


def test_get_inventory_products_returns_all_products():
    products = get_inventory_products()

    assert isinstance(products, list)
    assert len(products) > 0

    for product in products:
        assert "product_id" in product
        assert "name" in product
        assert "stock_quantity" in product


def test_get_inventory_products_filters_by_category():
    products = get_inventory_products("hygiene")

    for product in products:
        assert product["category"] == "hygiene"


def test_get_inventory_products_invalid_category_returns_empty_list():
    products = get_inventory_products("invalid")

    assert products == []


def test_inventory_agent_returns_stock_report():
    result = inventory_agent()

    assert isinstance(result, str)
    assert "گزارش موجودی انبار" in result


def test_inventory_agent_filters_category():
    result = inventory_agent("hygiene")

    assert "بهداشتی" in result


def test_inventory_agent_rejects_invalid_category():
    result = inventory_agent("invalid")

    assert result == "دسته‌بندی موردنظر معتبر نیست."


def test_inventory_agent_identifies_out_of_stock_products():
    result = inventory_agent()

    assert "ناموجود" in result


def test_get_low_stock_products_returns_list():
    products = get_low_stock_products()

    assert isinstance(products, list)

    for product in products:
        assert product["is_active"] == 1
        assert product["stock_quantity"] <= 5


def test_get_out_of_stock_products_returns_list():
    products = get_out_of_stock_products()

    assert isinstance(products, list)

    for product in products:
        assert product["is_active"] == 1
        assert product["stock_quantity"] == 0