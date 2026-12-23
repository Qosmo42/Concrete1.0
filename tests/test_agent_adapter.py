from core.agent_adapter import run_agent
from core.agent_response import AgentResponse


def sample_agent(message):
    return f"پاسخ: {message}"


def test_run_agent_success():

    result = run_agent(
        "sales",
        sample_agent,
        "سلام"
    )

    assert isinstance(result, AgentResponse)
    assert result.agent_name == "sales"
    assert result.success is True
    assert result.message == "پاسخ: سلام"
    assert result.error is None


def test_run_agent_error():

    def failing_agent():
        raise ValueError("Test error")

    result = run_agent(
        "sales",
        failing_agent
    )

    assert isinstance(result, AgentResponse)
    assert result.agent_name == "sales"
    assert result.success is False
    assert result.error == "Test error"