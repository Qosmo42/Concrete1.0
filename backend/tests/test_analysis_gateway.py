from __future__ import annotations

import json
from uuid import uuid4

import httpx
import pytest

from app.core.config import Settings
from app.core.errors import AppError
from app.services.model_gateway import (
    MeetingEvidence,
    ModelGatewayError,
    OpenAICompatibleModelGateway,
)


def _settings() -> Settings:
    return Settings(
        _env_file=None,
        database_url="sqlite+aiosqlite:///:memory:",
        vector_dimensions=8,
        model_provider="dashscope",
        model_base_url="https://dashscope.aliyuncs.com/compatible-mode/v1",
        model_api_key=None,
        asr_api_key="shared-dashscope-test-key",
        chat_model="qwen-plus",
        analysis_model="qwen-plus",
        embedding_model="text-embedding-test",
        model_timeout_seconds=5,
    )


@pytest.mark.asyncio
async def test_dashscope_gateway_requests_json_mode_and_parses_request_metadata() -> None:
    segment_id = uuid4()

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/compatible-mode/v1/chat/completions"
        assert request.headers["authorization"] == "Bearer shared-dashscope-test-key"
        payload = json.loads(request.content)
        assert payload["model"] == "qwen-plus"
        assert payload["response_format"] == {"type": "json_object"}
        assert payload["enable_thinking"] is False
        assert "JSON" in payload["messages"][1]["content"]
        assert str(segment_id) in payload["messages"][1]["content"]
        return httpx.Response(
            200,
            headers={"x-request-id": "request-1234567890abcdef"},
            json={
                "choices": [
                    {
                        "message": {
                            "content": json.dumps(
                                {
                                    "summary": {
                                        "title": "联调会",
                                        "overview": "完成会议分析联调。",
                                        "key_points": [],
                                    },
                                    "decisions": [],
                                    "action_items": [],
                                },
                                ensure_ascii=False,
                            )
                        }
                    }
                ]
            },
        )

    gateway = OpenAICompatibleModelGateway(
        _settings(),
        transport=httpx.MockTransport(handler),
    )
    output = await gateway.analyze_meeting(
        segments=[
            MeetingEvidence(
                segment_id=segment_id,
                sequence=1,
                start_ms=0,
                end_ms=1_000,
                speaker=None,
                text="我们完成联调。",
            )
        ],
        prompt_version="meeting-analysis-v1",
    )

    assert output.provider == "dashscope"
    assert output.model == "qwen-plus"
    assert output.request_id == "request-1234567890abcdef"
    assert output.duration_ms >= 0
    assert json.loads(output.content)["summary"]["title"] == "联调会"


@pytest.mark.asyncio
async def test_dashscope_gateway_maps_auth_failure_without_returning_provider_body() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        del request
        return httpx.Response(
            401,
            headers={"x-request-id": "request-auth-failure-1234"},
            json={"message": "shared-dashscope-test-key is invalid"},
        )

    gateway = OpenAICompatibleModelGateway(
        _settings(),
        transport=httpx.MockTransport(handler),
    )
    with pytest.raises(ModelGatewayError) as captured:
        await gateway.analyze_meeting(
            segments=[
                MeetingEvidence(
                    segment_id=uuid4(),
                    sequence=1,
                    start_ms=0,
                    end_ms=1_000,
                    speaker=None,
                    text="非敏感测试文本",
                )
            ],
            prompt_version="meeting-analysis-v1",
        )

    assert captured.value.code == "MODEL_AUTH_INVALID"
    assert captured.value.retryable is False
    assert "shared-dashscope-test-key" not in captured.value.safe_message


@pytest.mark.asyncio
async def test_embedding_gateway_maps_account_arrears_to_safe_service_error() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        del request
        return httpx.Response(
            400,
            headers={"x-request-id": "embedding-arrears-request-1234"},
            json={
                "error": {
                    "code": "Arrearage",
                    "message": "provider billing details must not be returned",
                }
            },
        )

    gateway = OpenAICompatibleModelGateway(
        _settings(),
        transport=httpx.MockTransport(handler),
    )
    with pytest.raises(ModelGatewayError) as captured:
        await gateway.embed("non-sensitive embedding smoke text", dimensions=8)

    assert isinstance(captured.value, AppError)
    assert captured.value.code == "MODEL_ACCOUNT_ARREARS"
    assert captured.value.status_code == 503
    assert captured.value.retryable is False
    assert "provider billing details" not in captured.value.safe_message


@pytest.mark.asyncio
async def test_embedding_gateway_sends_configured_dimensions_and_returns_metadata() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/compatible-mode/v1/embeddings"
        payload = json.loads(request.content)
        assert payload == {
            "model": "text-embedding-test",
            "input": "non-sensitive embedding smoke text",
            "dimensions": 8,
        }
        return httpx.Response(
            200,
            headers={"x-request-id": "embedding-request-1234"},
            json={"data": [{"embedding": [0.25] * 8}]},
        )

    gateway = OpenAICompatibleModelGateway(
        _settings(),
        transport=httpx.MockTransport(handler),
    )
    output = await gateway.embed(
        "non-sensitive embedding smoke text",
        dimensions=8,
    )

    assert output.vector == [0.25] * 8
    assert output.model == "text-embedding-test"
    assert output.request_id == "embedding-request-1234"
    assert output.duration_ms is not None


@pytest.mark.asyncio
async def test_qa_gateway_sends_only_the_question_and_retrieved_contexts() -> None:
    normalized_context = (
        '{"content":"reviewed fact","due_at":null,"object_type":"key_point",'
        '"owner":null,"schema_version":"knowledge-object-index-v1",'
        '"title":"reviewed title"}'
    )

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/compatible-mode/v1/chat/completions"
        payload = json.loads(request.content)
        assert payload["model"] == "qwen-plus"
        assert payload["temperature"] == 0
        assert payload["enable_thinking"] is False
        assert "只能使用本次请求提供的证据" in payload["messages"][0]["content"]
        assert "What is the reviewed fact?" in payload["messages"][1]["content"]
        assert normalized_context in payload["messages"][1]["content"]
        return httpx.Response(
            200,
            json={"choices": [{"message": {"content": "reviewed fact"}}]},
        )

    gateway = OpenAICompatibleModelGateway(
        _settings(),
        transport=httpx.MockTransport(handler),
    )
    output = await gateway.answer(
        question="What is the reviewed fact?",
        contexts=[normalized_context],
    )

    assert output.answer == "reviewed fact"
    assert output.model == "qwen-plus"


@pytest.mark.asyncio
async def test_xiaomi_gateway_uses_mimo_thinking_contract_and_separate_embedding() -> None:
    seen: list[tuple[str, str]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        payload = json.loads(request.content)
        seen.append((request.url.host, request.url.path))
        if request.url.host == "api.xiaomimimo.com":
            assert request.headers["authorization"] == "Bearer mimo-test-key"
            assert payload["model"] == "mimo-v2.5-pro"
            assert payload["thinking"] == {"type": "disabled"}
            assert "enable_thinking" not in payload
            return httpx.Response(
                200,
                json={"choices": [{"message": {"content": "小米模型回答"}}]},
            )
        assert request.url.host == "dashscope.aliyuncs.com"
        assert request.headers["authorization"] == "Bearer embedding-test-key"
        assert payload["model"] == "text-embedding-v4"
        return httpx.Response(200, json={"data": [{"embedding": [0.5] * 8}]})

    settings = Settings(
        _env_file=None,
        environment="test",
        database_url="sqlite+aiosqlite:///:memory:",
        vector_dimensions=8,
        model_provider="xiaomi_mimo",
        model_base_url="https://api.xiaomimimo.com/v1",
        mimo_api_key="mimo-test-key",
        chat_model="mimo-v2.5-pro",
        analysis_model="mimo-v2.5-pro",
        embedding_provider="dashscope",
        embedding_base_url="https://dashscope.aliyuncs.com/compatible-mode/v1",
        embedding_api_key="embedding-test-key",
        embedding_model="text-embedding-v4",
    )
    gateway = OpenAICompatibleModelGateway(
        settings,
        transport=httpx.MockTransport(handler),
    )

    answer = await gateway.answer(question="测试问题", contexts=["测试证据"])
    embedding = await gateway.embed("测试问题", dimensions=8)

    assert answer.model == "mimo-v2.5-pro"
    assert answer.answer == "小米模型回答"
    assert embedding.vector == [0.5] * 8
    assert seen == [
        ("api.xiaomimimo.com", "/v1/chat/completions"),
        ("dashscope.aliyuncs.com", "/compatible-mode/v1/embeddings"),
    ]
