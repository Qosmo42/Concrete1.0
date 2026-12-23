import pytest

from agents.sales_agent import sales_agent
from tools.database import initialize_database, add_product
from config import settings


@pytest.fixture
def test_database(tmp_path, monkeypatch):
    """
    Create an isolated temporary database for testing.
    """

    test_db_path = tmp_path / "test_retail.db"

    monkeypatch.setattr(
        settings,
        "DATABASE_PATH",
        test_db_path
    )

    import tools.database as database

    monkeypatch.setattr(
        database,
        "DATABASE_PATH",
        test_db_path
    )

    initialize_database()

    add_product(
        name="کرم آزمایشی",
        category="cosmetic",
        price=200000,
        brand="برند آزمایشی",
        description="کرم مرطوب کننده آزمایشی",
        ingredients="آب، گلیسیرین، روغن بادام",
        usage_instructions="روزانه دو بار روی پوست تمیز استفاده شود.",
        allergens="حاوی روغن بادام",
        stock_quantity=10,
        expiry_date="2027-12-31"
    )

    add_product(
        name="شامپو موهای خشک",
        category="hygiene",
        price=250000,
        brand="برند آزمایشی",
        description="شامپو مناسب موهای خشک",
        stock_quantity=20
    )


def test_product_ingredients(test_database):
    response = sales_agent(
        "ترکیبات کرم آزمایشی چیست؟"
    )

    assert "آب، گلیسیرین، روغن بادام" in response


def test_product_usage_instructions(test_database):
    response = sales_agent(
        "روش مصرف کرم آزمایشی چیست؟"
    )

    assert "روزانه دو بار روی پوست تمیز استفاده شود." in response


def test_product_allergens(test_database):
    response = sales_agent(
        "آیا کرم آزمایشی آلرژن دارد؟"
    )

    assert "حاوی روغن بادام" in response


def test_product_expiry_date(test_database):
    response = sales_agent(
        "تاریخ انقضای کرم آزمایشی چیست؟"
    )

    assert "2027-12-31" in response


def test_missing_product_ingredients(test_database):
    response = sales_agent(
        "ترکیبات شامپو موهای خشک چیست؟"
    )

    assert "در دیتابیس ثبت نشده است" in response