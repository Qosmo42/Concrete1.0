import pytest

from app.agent.client import FakeClient, FakeMessage, text_block, tool_use_block


def test_fake_client_replays_and_records():
    c = FakeClient([FakeMessage([tool_use_block("finish", {"summary": "x", "verdict": "none"})], stop_reason="tool_use"),
                    RuntimeError("boom")])
    r = c.messages.create(model="m", max_tokens=1, messages=[{"role": "user", "content": "hi"}])
    assert r.stop_reason == "tool_use"
    assert r.content[0].type == "tool_use" and r.content[0].id.startswith("toolu_")
    assert r.content[0].model_dump(mode="json", exclude_none=True)["name"] == "finish"
    assert c.calls[0]["model"] == "m"
    with pytest.raises(RuntimeError):
        c.messages.create(model="m", max_tokens=1, messages=[])
    with pytest.raises(AssertionError):
        c.messages.create(model="m", max_tokens=1, messages=[])


def test_text_block_dump():
    b = text_block("hello")
    assert b.model_dump(mode="json", exclude_none=True) == {"type": "text", "text": "hello"}
