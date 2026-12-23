
from unittest.mock import patch

from agents.support_agent import support_agent, normalize_phone


SAMPLE_ORDER = {
    "order_id": 10,
    "customer_name": "Ali",
    "customer_phone": "09123456789",
    "total_amount": 500000,
    "payment_status": "pending",
    "order_status": "registered",
    "items": [
        {
            "product_name": "Test Product",
            "quantity": 2,
            "subtotal": 500000
        }
    ],
    "shipment": {
        "tracking_code": "TR123",
        "carrier": "Test Carrier",
        "shipment_status": "preparing"
    }
}


def test_normalize_persian_phone():
    assert normalize_phone("۰۹۱۲۳۴۵۶۷۸۹") == "09123456789"


def test_normalize_iran_country_code():
    assert normalize_phone("989123456789") == "09123456789"


def test_invalid_phone_type():
    assert normalize_phone(123456789) == ""


@patch("agents.support_agent.get_order_details")
def test_successful_order_lookup(mock_get_order):
    mock_get_order.return_value = SAMPLE_ORDER

    result = support_agent(10, "09123456789")

    assert "Ali" in result
    assert "500,000" in result
    assert "Test Product" in result
    assert "TR123" in result


@patch("agents.support_agent.get_order_details")
def test_wrong_customer_phone(mock_get_order):
    mock_get_order.return_value = SAMPLE_ORDER

    result = support_agent(10, "09999999999")

    assert "مطابقت ندارد" in result


@patch("agents.support_agent.get_order_details")
def test_order_not_found(mock_get_order):
    mock_get_order.return_value = None

    result = support_agent(999, "09123456789")

    assert "پیدا نشد" in result


@patch("agents.support_agent.get_order_details")
def test_invalid_order_id(mock_get_order):
    result = support_agent("abc", "09123456789")

    assert "شماره سفارش معتبر نیست" in result
    mock_get_order.assert_not_called()


@patch("agents.support_agent.get_order_details")
def test_float_order_id_rejected(mock_get_order):
    result = support_agent(10.5, "09123456789")

    assert "شماره سفارش معتبر نیست" in result
    mock_get_order.assert_not_called()


@patch("agents.support_agent.get_order_details")
def test_boolean_order_id_rejected(mock_get_order):
    result = support_agent(True, "09123456789")

    assert "شماره سفارش معتبر نیست" in result
    mock_get_order.assert_not_called()


@patch("agents.support_agent.get_order_details")
def test_missing_tracking_code(mock_get_order):
    order = SAMPLE_ORDER.copy()
    order["shipment"] = {
        "tracking_code": None,
        "carrier": None,
        "shipment_status": "preparing"
    }

    mock_get_order.return_value = order

    result = support_agent(10, "09123456789")

    assert "کد رهگیری هنوز ثبت نشده است" in result


@patch("agents.support_agent.get_order_details")
def test_missing_shipment(mock_get_order):
    order = SAMPLE_ORDER.copy()
    order["shipment"] = None

    mock_get_order.return_value = order

    result = support_agent(10, "09123456789")

    assert "اطلاعات ارسال ثبت نشده است" in result
