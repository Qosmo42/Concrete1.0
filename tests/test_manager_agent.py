
import pytest

from unittest.mock import patch

from agents.manager_agent import (
    manager_agent,
    detect_agent,
    detect_agents,
    detect_category,
)
from core.agent_response import AgentResponse


@pytest.mark.parametrize(
    "message, expected",
    [
        ("چه محصولاتی دارید؟", "sales"),
        ("وضعیت سفارش من چیست؟", "support"),
        ("گزارش موجودی انبار", "inventory"),
        ("گزارش بازاریابی محصولات", "marketing"),
    ],
)
def test_detect_agent(message, expected):
    assert detect_agent(message) == expected


@pytest.mark.parametrize(
    "message, expected",
    [
        ("محصولات آرایشی", "cosmetic"),
        ("محصولات بهداشتی", "hygiene"),
        ("محصولات خوراکی", "food"),
        ("گزارش محصولات", None),
    ],
)
def test_detect_category(message, expected):
    assert detect_category(message) == expected


def test_detect_agent_invalid_input():
    assert detect_agent("") is None
    assert detect_agent(None) is None


def test_manager_unknown_request():
    result = manager_agent("سلام")

    assert isinstance(result, AgentResponse)
    assert result.agent_name == "manager"
    assert result.success is False


def test_manager_sales_routing():
    result = manager_agent("چه محصولاتی دارید؟")

    assert result.agent_name == "sales"
    assert result.success is True
    assert result.message


def test_manager_inventory_routing():
    result = manager_agent("گزارش موجودی انبار محصولات بهداشتی")

    assert result.agent_name == "inventory"
    assert result.success is True
    assert result.message


def test_manager_marketing_routing():
    result = manager_agent("گزارش بازاریابی محصولات آرایشی")

    assert result.agent_name == "marketing"
    assert result.success is True
    assert result.message


def test_manager_support_missing_information():
    result = manager_agent("وضعیت سفارش من چیست؟")

    assert result.agent_name == "support"
    assert result.success is False
    assert "شماره سفارش" in result.message


def test_manager_support_success():
    result = manager_agent(
        "وضعیت سفارش من چیست؟",
        order_id=1,
        customer_phone="09123456789",
    )

    assert result.agent_name == "support"
    assert result.success is True
    assert "Test Customer" in result.message
    assert "250,000" in result.message


@pytest.mark.parametrize(
    "message, expected",
    [
        (
            "محصولات آرایشی را معرفی کن و موجودی انبار را گزارش بده",
            ["inventory", "sales"],
        ),
        ("گزارش بازاریابی محصولات آرایشی", ["marketing"]),
        ("چه محصولاتی دارید؟", ["sales"]),
        ("وضعیت سفارش من چیست؟", ["support"]),
        ("سلام", []),
    ],
)
def test_detect_agents(message, expected):
    assert detect_agents(message) == expected


def test_manager_multiple_agents_success():
    result = manager_agent(
        "محصولات آرایشی را معرفی کن و موجودی انبار را گزارش بده"
    )

    assert result.agent_name == "manager"
    assert result.success is True
    assert "بخش انبار" in result.message
    assert "بخش فروش" in result.message


def test_manager_multiple_agents_combines_responses():
    with patch(
        "agents.manager_agent.execute_agent"
    ) as mock_execute:

        mock_execute.side_effect = [
            AgentResponse(
                agent_name="inventory",
                success=True,
                message="گزارش موجودی آزمایشی",
            ),
            AgentResponse(
                agent_name="sales",
                success=True,
                message="گزارش فروش آزمایشی",
            ),
        ]

        result = manager_agent(
            "محصولات آرایشی را معرفی کن و موجودی انبار را گزارش بده"
        )

    assert result.agent_name == "manager"
    assert result.success is True
    assert "گزارش موجودی آزمایشی" in result.message
    assert "گزارش فروش آزمایشی" in result.message
    assert mock_execute.call_count == 2


def test_manager_multiple_agents_partial_failure():
    with patch(
        "agents.manager_agent.execute_agent"
    ) as mock_execute:

        mock_execute.side_effect = [
            AgentResponse(
                agent_name="inventory",
                success=False,
                message="خطای آزمایشی انبار",
                error="Inventory error",
            ),
            AgentResponse(
                agent_name="sales",
                success=True,
                message="گزارش فروش موفق",
            ),
        ]

        result = manager_agent(
            "محصولات آرایشی را معرفی کن و موجودی انبار را گزارش بده"
        )

    assert result.agent_name == "manager"
    assert result.success is False
    assert "خطای آزمایشی انبار" in result.message
    assert "گزارش فروش موفق" in result.message
    assert "Inventory error" in result.error
    assert mock_execute.call_count == 2


def test_manager_multiple_agents_with_support_missing_information():
    result = manager_agent(
        "وضعیت سفارش من را بررسی کن و موجودی انبار را گزارش بده"
    )

    assert result.agent_name == "manager"
    assert result.success is False
    assert "بخش پشتیبانی" in result.message
    assert "شماره سفارش" in result.message
    assert "بخش انبار" in result.message

def test_manager_invalid_message():
    result = manager_agent(None)

    assert result.agent_name == "manager"
    assert result.success is False
    assert result.error == "Invalid user message"


def test_manager_invalid_category():
    result = manager_agent(
        "گزارش موجودی انبار",
        category="invalid_category",
    )

    assert result.agent_name == "manager"
    assert result.success is False
    assert "معتبر نیست" in result.message


def test_manager_continues_after_agent_exception():
    with patch(
        "agents.manager_agent.execute_agent"
    ) as mock_execute:

        mock_execute.side_effect = [
            RuntimeError("Unexpected inventory error"),
            AgentResponse(
                agent_name="sales",
                success=True,
                message="گزارش فروش موفق",
            ),
        ]

        result = manager_agent(
            "محصولات آرایشی را معرفی کن و موجودی انبار را گزارش بده"
        )

    assert result.agent_name == "manager"
    assert result.success is False
    assert "اجرای این بخش با خطا مواجه شد" in result.message
    assert "گزارش فروش موفق" in result.message
    assert mock_execute.call_count == 2


def test_manager_rejects_invalid_agent_response():
    with patch(
        "agents.manager_agent.execute_agent",
        return_value="invalid response",
    ):

        result = manager_agent(
            "محصولات آرایشی را معرفی کن و موجودی انبار را گزارش بده"
        )

    assert result.agent_name == "manager"
    assert result.success is False
    assert "خروجی Agent معتبر نیست" in result.message

def test_manager_support_rejects_invalid_order_id():
    result = manager_agent(
        "وضعیت سفارش من چیست؟",
        order_id="abc",
        customer_phone="09123456789",
    )

    assert result.agent_name == "support"
    assert result.success is False
    assert "شماره سفارش معتبر نیست" in result.message


def test_manager_support_rejects_invalid_phone():
    result = manager_agent(
        "وضعیت سفارش من چیست؟",
        order_id=1,
        customer_phone=123456789,
    )

    assert result.agent_name == "support"
    assert result.success is False
    assert "شماره تلفن" in result.message


def test_manager_support_rejects_boolean_order_id():
    result = manager_agent(
        "وضعیت سفارش من چیست؟",
        order_id=True,
        customer_phone="09123456789",
    )

    assert result.agent_name == "support"
    assert result.success is False
    assert "شماره سفارش معتبر نیست" in result.message
