
from agents.sales_agent import sales_agent
from agents.support_agent import support_agent
from agents.marketing_agent import marketing_agent
from agents.inventory_agent import inventory_agent

from core.agent_adapter import run_agent
from core.agent_response import AgentResponse


AGENT_REGISTRY = {
    "sales": sales_agent,
    "support": support_agent,
    "marketing": marketing_agent,
    "inventory": inventory_agent,
}


AGENT_TITLES = {
    "sales": "بخش فروش",
    "support": "بخش پشتیبانی",
    "marketing": "بخش بازاریابی",
    "inventory": "بخش انبار",
}


CATEGORY_KEYWORDS = {
    "cosmetic": ["آرایشی", "cosmetic"],
    "hygiene": ["بهداشتی", "hygiene"],
    "food": ["خوراکی", "غذایی", "food"],
}


SUPPORT_KEYWORDS = [
    "سفارش",
    "پیگیری",
    "رهگیری",
    "ارسال",
    "کد رهگیری",
    "وضعیت پرداخت",
]


INVENTORY_KEYWORDS = [
    "موجودی",
    "گزارش انبار",
    "گزارش موجودی",
    "موجودی انبار",
    "موجودی کالا",
    "کمبود موجودی",
    "ناموجود",
    "انبار",
    "کم موجود",
]


MARKETING_KEYWORDS = [
    "بازاریابی",
    "محصولات قابل معرفی",
    "گزارش بازاریابی",
]


SALES_KEYWORDS = [
    "قیمت",
    "ترکیبات",
    "آلرژن",
    "روش مصرف",
    "چه کالاهایی",
    "چه محصولاتی",
]


def detect_agent(user_message):
    """
    Identify which employee agent should handle the request.
    Preserves the original single-agent routing behavior.
    """

    if not isinstance(user_message, str) or not user_message.strip():
        return None

    message = user_message.strip().lower()

    if any(keyword in message for keyword in SUPPORT_KEYWORDS):
        return "support"

    if any(keyword in message for keyword in INVENTORY_KEYWORDS):
        return "inventory"

    if any(keyword in message for keyword in MARKETING_KEYWORDS):
        return "marketing"

    if any(keyword in message for keyword in SALES_KEYWORDS):
        return "sales"

    return None


def detect_category(user_message):
    """
    Extract product category from the user's message.
    """

    if not isinstance(user_message, str):
        return None

    message = user_message.strip().lower()

    for category, keywords in CATEGORY_KEYWORDS.items():
        if any(keyword in message for keyword in keywords):
            return category

    return None


def detect_agents(user_message):
    """
    Identify all employee agents required for a request.
    Returns agent names in execution order.
    """

    if not isinstance(user_message, str) or not user_message.strip():
        return []

    message = user_message.strip().lower()
    detected_agents = []

    if any(keyword in message for keyword in SUPPORT_KEYWORDS):
        detected_agents.append("support")

    if any(keyword in message for keyword in INVENTORY_KEYWORDS):
        detected_agents.append("inventory")

    marketing_requested = any(
        keyword in message
        for keyword in MARKETING_KEYWORDS
    )

    if marketing_requested:
        detected_agents.append("marketing")

    sales_requested = (
        any(keyword in message for keyword in SALES_KEYWORDS)
        or (
            "معرفی" in message
            and "محصولات" in message
            and not marketing_requested
        )
    )

    if sales_requested:
        detected_agents.append("sales")

    return detected_agents


def execute_agent(
    agent_name,
    user_message,
    order_id=None,
    customer_phone=None,
    category=None,
):
    """
    Execute one employee agent through the standard adapter.
    """

    if agent_name not in AGENT_REGISTRY:
        return AgentResponse(
            agent_name=str(agent_name),
            success=False,
            message="Agent موردنظر در سیستم ثبت نشده است.",
            error=f"Unknown agent: {agent_name}",
        )

    if agent_name == "sales":
        return run_agent(
            agent_name,
            AGENT_REGISTRY[agent_name],
            user_message,
        )

    if agent_name == "support":

        if order_id is None or customer_phone is None:
            return AgentResponse(
                agent_name="support",
                success=False,
                message=(
                    "برای پیگیری سفارش، شماره سفارش و "
                    "شماره تلفن ثبت‌شده هنگام سفارش لازم است."
                ),
            )

        return run_agent(
            agent_name,
            AGENT_REGISTRY[agent_name],
            order_id,
            customer_phone,
        )

    selected_category = (
        category
        if category is not None
        else detect_category(user_message)
    )

    if selected_category not in (
        None,
        *CATEGORY_KEYWORDS.keys(),
    ):
        return AgentResponse(
            agent_name=agent_name,
            success=False,
            message="دسته‌بندی واردشده معتبر نیست.",
            error=f"Invalid category: {selected_category}",
        )

    return run_agent(
        agent_name,
        AGENT_REGISTRY[agent_name],
        selected_category,
    )


def safe_execute_agent(
    agent_name,
    user_message,
    order_id=None,
    customer_phone=None,
    category=None,
):
    """
    Execute an agent without allowing unexpected exceptions
    to interrupt the manager workflow.
    """

    try:
        result = execute_agent(
            agent_name,
            user_message,
            order_id,
            customer_phone,
            category,
        )

        if not isinstance(result, AgentResponse):
            return AgentResponse(
                agent_name=agent_name,
                success=False,
                message="خروجی Agent معتبر نیست.",
                error="Invalid agent response type",
            )

        return result

    except Exception as error:
        return AgentResponse(
            agent_name=agent_name,
            success=False,
            message="اجرای این بخش با خطا مواجه شد.",
            error=str(error),
        )


def manager_agent(
    user_message,
    order_id=None,
    customer_phone=None,
    category=None,
):
    """
    Central manager that routes requests to one or multiple agents.
    """

    if not isinstance(user_message, str) or not user_message.strip():
        return AgentResponse(
            agent_name="manager",
            success=False,
            message="لطفاً یک درخواست متنی معتبر وارد کنید.",
            error="Invalid user message",
        )

    if category is not None and category not in (
        None,
        *CATEGORY_KEYWORDS.keys(),
    ):
        return AgentResponse(
            agent_name="manager",
            success=False,
            message="دسته‌بندی واردشده معتبر نیست.",
            error=f"Invalid category: {category}",
        )

    detected_agents = detect_agents(user_message)

    if not detected_agents:
        return AgentResponse(
            agent_name="manager",
            success=False,
            message="متوجه نشدم درخواست شما مربوط به کدام بخش است.",
        )

    # Preserve the previous single-agent response behavior.
    if len(detected_agents) == 1:
        return safe_execute_agent(
            detected_agents[0],
            user_message,
            order_id,
            customer_phone,
            category,
        )

    # Execute multiple agents independently.
    results = []

    for agent_name in detected_agents:
        result = safe_execute_agent(
            agent_name,
            user_message,
            order_id,
            customer_phone,
            category,
        )

        results.append(result)

    # Combine employee responses.
    combined_messages = []

    for result in results:
        title = AGENT_TITLES.get(
            result.agent_name,
            result.agent_name,
        )

        combined_messages.append(
            f"{title}:\n{result.message}"
        )

    combined_message = "\n\n".join(combined_messages)

    all_successful = all(
        result.success for result in results
    )

    errors = [
        f"{result.agent_name}: {result.error}"
        for result in results
        if result.error
    ]

    combined_error = (
        "\n".join(errors)
        if errors
        else None
    )

    return AgentResponse(
        agent_name="manager",
        success=all_successful,
        message=combined_message,
        error=combined_error,
    )
