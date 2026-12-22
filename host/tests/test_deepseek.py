"""Exercise the real SDK parser against local SSE bytes."""

import json

import httpx
import pytest
from openai import AsyncOpenAI

from phone_agent.config import Settings
from phone_agent.llm import deepseek
from phone_agent.llm.deepseek import (
    ConversationBuilder,
    DeepSeekClient,
    ModelTurn,
    ToolCall,
)


def event(delta, finish=None):
    choice = {"index": 0, "delta": delta, "finish_reason": finish}
    chunk = {
        "id": "chunk",
        "created": 1,
        "model": "deepseek-flash",
        "object": "chat.completion.chunk",
        "choices": [choice],
    }
    return f"data: {json.dumps(chunk)}\n\n"


def function(index, id, name, arguments):
    return {
        "index": index,
        "type": "function",
        "id": id,
        "function": {"name": name, "arguments": arguments},
    }


@pytest.mark.parametrize("effort", ["max", "none", "high", "low"])
async def test_stream_payload_and_interleaved_calls(monkeypatch, effort):
    first = function(0, "a", "memory_get_", '{"platform":"p",')
    other = function(1, "b", "tap", '{"x":')
    chunks = [
        event({"reasoning_content": "look "}),
        event({"reasoning_content": "closely", "content": "one"}),
        event({"content": " move", "tool_calls": [other, first]}),
        event(
            {
                "tool_calls": [
                    function(1, None, None, '5,"y":6}'),
                    function(0, None, "contact", '"handle":"h"}'),
                ]
            }
        ),
        event({}, "tool_calls"),
        "data: [DONE]\n\n",
    ]
    requests = []

    def handler(request):
        requests.append(json.loads(request.content))
        assert request.url == "https://api.deepseek.com/chat/completions"
        return httpx.Response(
            200, headers={"content-type": "text/event-stream"}, content="".join(chunks)
        )

    def client(**kwargs):
        assert kwargs["max_retries"] == 0
        return AsyncOpenAI(
            **kwargs,
            http_client=httpx.AsyncClient(
                transport=httpx.MockTransport(handler), trust_env=False
            ),
        )

    monkeypatch.setattr(deepseek, "AsyncOpenAI", client)
    model = DeepSeekClient(
        Settings(deepseek_api_key="test", deepseek_reasoning_effort=effort)
    )
    deltas = []

    async def thought(value):
        deltas.append(("thinking", value))

    async def content(value):
        deltas.append(("content", value))

    try:
        turn = await model.complete(
            [{"role": "user", "content": "go"}],
            [],
            on_reasoning_delta=thought,
            on_content_delta=content,
        )
    finally:
        await model.close()

    (payload,) = requests
    assert payload["stream"] is True
    assert payload["model"] == "deepseek-flash"
    assert (
        not {"temperature", "top_p", "presence_penalty", "frequency_penalty"}
        & payload.keys()
    )
    if effort == "none":
        assert "reasoning_effort" not in payload
        assert payload["thinking"] == {"type": "disabled"}
    else:
        assert payload["reasoning_effort"] == effort
        assert payload["thinking"] == {"type": "enabled"}
    assert deltas == [
        ("thinking", "look "),
        ("thinking", "closely"),
        ("content", "one"),
        ("content", " move"),
    ]
    assert turn == ModelTurn(
        "look closely",
        "one move",
        [
            ToolCall("a", "memory_get_contact", '{"platform":"p","handle":"h"}'),
            ToolCall("b", "tap", '{"x":5,"y":6}'),
        ],
        "tool_calls",
    )


def test_history_preserves_reasoning_and_prunes_only_old_image_parts():
    history = ConversationBuilder("system", visual_history_window=2)
    history.user("Mission")
    call = ToolCall("c1", "notif_list", "{}")
    for i in range(4):
        history.observation(f"tree-{i}", f"hash-{i}", b"jpeg")
        history.assistant(ModelTurn(f"thought-{i}", "", [call], "tool_calls"))
        history.tool(call, {"value": i})
    messages = history.messages
    assert [msg["role"] for msg in messages] == ["system", "user"] + [
        "user",
        "assistant",
        "tool",
    ] * 4
    for i in range(4):
        screen, answer, tool = messages[2 + i * 3 : 5 + i * 3]
        text, image = screen["content"]
        assert text["text"] == f"tree-{i}"
        if i < 2:
            assert image == {
                "type": "text",
                "text": f"[previous screenshot omitted · tree_hash=hash-{i}]",
            }
        else:
            assert image["image_url"]["url"] == "data:image/jpeg;base64,anBlZw=="
        assert answer["reasoning_content"] == f"thought-{i}"
        assert answer["tool_calls"] == [call.wire()]
        assert "image_url" not in json.dumps([answer, tool])
        assert tool["tool_call_id"] == call.id
        assert json.loads(tool["content"]) == {"value": i}


def test_no_key_needed_until_client_creation():
    settings = Settings()
    with pytest.raises(ValueError, match="DEEPSEEK_API_KEY"):
        DeepSeekClient(settings)
