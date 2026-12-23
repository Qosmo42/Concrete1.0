import pytest

from agents.marketing_agent import (
    get_marketing_products,
    marketing_agent,
)


def test_get_marketing_products_returns_available_products():
    products = get_marketing_products()

    assert isinstance(products, list)

    for product in products:
        assert product["stock_quantity"] > 0


def test_get_marketing_products_filters_by_category():
    products = get_marketing_products("hygiene")

    for product in products:
        assert product["category"] == "hygiene"


def test_get_marketing_products_rejects_no_data():
    products = get_marketing_products("food")

    assert isinstance(products, list)


def test_marketing_agent_returns_products():
    result = marketing_agent()

    assert isinstance(result, str)
    assert "محصولات قابل معرفی فروشگاه" in result


def test_marketing_agent_filters_category():
    result = marketing_agent("hygiene")

    assert "بهداشتی" in result


def test_marketing_agent_rejects_invalid_category():
    result = marketing_agent("invalid")

    assert result == "دسته‌بندی موردنظر معتبر نیست."


def test_marketing_agent_does_not_show_out_of_stock_products():
    result = marketing_agent()

    assert "شامپو بدن" not in result