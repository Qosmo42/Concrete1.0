from types import SimpleNamespace

from app.config import Settings
from app.schemas import ChatMessage
from app.services import gemini


def test_settings_migrates_deprecated_gemini_model(caplog):
    settings = Settings(gemini_model="gemini-2.5-flash")

    assert settings.gemini_model == "gemini-3.5-flash-lite"
    assert "is deprecated" in caplog.text


def test_gemini_runs_data_tool_and_returns_final_answer(monkeypatch):
    calls = []

    class FakeClient:
        def __init__(self, api_key):
            self.aio = SimpleNamespace(models=self, aclose=self.close)

        async def close(self):
            return None

        async def generate_content(self, **kwargs):
            calls.append(kwargs)
            if len(calls) == 1:
                function_call = SimpleNamespace(
                    name="fetch_magnitude_data",
                    args={"query": "Revenue this month"},
                )
                model_content = SimpleNamespace(parts=[SimpleNamespace(function_call=function_call)])
                return SimpleNamespace(
                    candidates=[SimpleNamespace(content=model_content)],
                    text=None,
                )
            return SimpleNamespace(candidates=[], text="Revenue grew 8%.")

    async def fake_fetch_data(query, settings):
        assert query == "Revenue this month"
        return {"revenue": 42000}

    monkeypatch.setattr(gemini.genai, "Client", FakeClient)
    monkeypatch.setattr(gemini, "fetch_data", fake_fetch_data)
    settings = Settings(gemini_api_key="test-key", magnitude_base_url="https://data.example.test")

    import asyncio

    reply, used_connector = asyncio.run(
        gemini.generate_reply(
            [
                ChatMessage(role="user", content="Revenue this month?"),
                ChatMessage(role="assistant", content="Let me check."),
                ChatMessage(role="user", content="Please do."),
            ],
            settings,
        )
    )

    assert reply == "Revenue grew 8%."
    assert used_connector is True
    assert calls[0]["model"] == "gemini-3.5-flash-lite"
    assert calls[0]["contents"][1].role == "model"
    assert calls[1]["contents"][-1].role == "tool"
