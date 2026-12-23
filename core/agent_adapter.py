
from core.agent_response import AgentResponse


def run_agent(agent_name, agent_function, *args, **kwargs):
    """
    Execute an agent and return a standardized response.
    """

    try:
        result = agent_function(*args, **kwargs)
        message = str(result)

        # Detect expected validation errors from the support agent.
        if agent_name == "support":
            validation_errors = (
                "شماره سفارش معتبر نیست.",
                "شماره تلفن معتبر نیست.",
            )

            if message.strip() in validation_errors:
                return AgentResponse(
                    agent_name=agent_name,
                    success=False,
                    message=message,
                )

        return AgentResponse(
            agent_name=agent_name,
            success=True,
            message=message,
        )

    except Exception as error:
        return AgentResponse(
            agent_name=agent_name,
            success=False,
            message="اجرای Agent با خطا مواجه شد.",
            error=str(error),
        )
