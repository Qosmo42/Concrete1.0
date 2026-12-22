from __future__ import annotations

import asyncio
import json
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
import pytest
from pydantic import SecretStr

from app.asr.base import AsrProviderError, ProviderJobState
from app.asr.dashscope_provider import DashScopeFunAsrProvider
from app.asr.http_provider import HttpAsrProvider, build_asr_provider
from app.asr.mimo_provider import MimoAsrProvider, XiaomiMiMoAsrProvider
from app.core.config import Settings
from app.core.security import redact_sensitive
from app.services.signed_audio import (
    create_signed_audio_url,
    verify_signed_audio_url,
)


def _settings(**updates: object) -> Settings:
    values: dict[str, object] = {
        "database_url": "sqlite+aiosqlite:///:memory:",
        "vector_dimensions": 8,
        "environment": "test",
        "asr_provider": "vendor-http",
        "asr_api_key": SecretStr("api-key-must-not-leak"),
        "asr_api_secret": SecretStr("api-secret-must-not-leak"),
        "asr_endpoint": "https://asr.example.test/jobs",
        "asr_region": "cn-test",
        "asr_timeout_seconds": 3,
        "asr_time_unit": "seconds",
    }
    values.update(updates)
    return Settings(_env_file=None, **values)


def test_http_provider_streams_file_maps_status_and_normalizes_seconds(
    tmp_path: Path,
) -> None:
    seen: list[tuple[str, str]] = []

    async def handler(request: httpx.Request) -> httpx.Response:
        seen.append((request.method, request.url.path))
        assert request.headers["Authorization"] == "Bearer api-key-must-not-leak"
        assert request.headers["X-API-Secret"] == "api-secret-must-not-leak"
        if request.method == "POST":
            assert request.headers["Idempotency-Key"] == "job-idempotency-001"
            assert request.headers["Content-Type"].startswith("multipart/form-data")
            return httpx.Response(
                202,
                json={"job_id": "job-remote-001", "status": "queued"},
                headers={"X-Request-ID": "request-submit-001"},
            )
        if request.url.path.endswith("/result"):
            return httpx.Response(
                200,
                json={
                    "status": "completed",
                    "full_text": "第一段。第二段。",
                    "segments": [
                        {
                            "id": "remote-segment-1",
                            "start": 0.25,
                            "end": 1.5,
                            "text": "第一段。",
                            "confidence": 0.95,
                        },
                        {
                            "id": "remote-segment-2",
                            "start": 1.5,
                            "end": 2.0,
                            "text": "第二段。",
                        },
                    ],
                },
                headers={"X-Request-ID": "request-result-001"},
            )
        return httpx.Response(
            200,
            json={"status": "processing"},
            headers={"X-Request-ID": "request-status-001"},
        )

    audio_path = tmp_path / "provider.wav"
    audio_path.write_bytes(b"RIFF-streamed-test")
    provider = HttpAsrProvider(
        _settings(),
        transport=httpx.MockTransport(handler),
    )

    async def exercise() -> None:
        submitted = await provider.submit(
            str(audio_path),
            idempotency_key="job-idempotency-001",
        )
        assert submitted.provider_job_id == "job-remote-001"
        assert submitted.request_id == "request-submit-001"
        status = await provider.get_status(submitted.provider_job_id)
        assert status.state == ProviderJobState.RUNNING
        result = await provider.get_result(submitted.provider_job_id)
        assert result.request_id == "request-result-001"
        assert [(item.start_ms, item.end_ms) for item in result.segments] == [
            (250, 1_500),
            (1_500, 2_000),
        ]
        assert result.segments[1].speaker is None
        assert result.segments[1].confidence is None

    asyncio.run(exercise())
    assert seen == [
        ("POST", "/jobs"),
        ("GET", "/jobs/job-remote-001"),
        ("GET", "/jobs/job-remote-001/result"),
    ]


def test_synchronous_provider_is_exposed_as_an_immediate_async_result(
    tmp_path: Path,
) -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "status": "completed",
                "segments": [
                    {
                        "start": 0,
                        "end": 1,
                        "text": "同步识别结果。",
                    }
                ],
            },
            headers={"X-Request-ID": "sync-request-001"},
        )

    audio_path = tmp_path / "sync.wav"
    audio_path.write_bytes(b"RIFF-sync-test")
    provider = HttpAsrProvider(
        _settings(asr_synchronous=True),
        transport=httpx.MockTransport(handler),
    )
    submitted = asyncio.run(provider.submit(str(audio_path)))
    assert submitted.provider_job_id == "sync-request-001"
    assert submitted.result is not None
    assert submitted.result.segments[0].end_ms == 1_000


def test_xiaomi_mimo_asr_contract_and_inline_result(tmp_path: Path) -> None:
    captured: dict[str, object] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["authorization"] = request.headers.get("Authorization")
        payload = json.loads(request.content)
        captured["payload"] = payload
        return httpx.Response(
            200,
            json={
                "id": "mimo-asr-request-001",
                "choices": [
                    {"message": {"role": "assistant", "content": "小米识别结果。"}}
                ],
                "usage": {"seconds": 1.25},
            },
        )

    audio_path = tmp_path / "question.wav"
    audio_path.write_bytes(b"RIFF-safe-test-audio")
    settings = _settings(
        asr_provider="xiaomi_mimo",
        asr_model="mimo-v2.5-asr",
        asr_endpoint="https://api.xiaomimimo.com/v1/chat/completions",
        asr_api_key=None,
        asr_api_secret=None,
        mimo_api_key=SecretStr("mimo-test-key"),
        asr_synchronous=True,
        asr_submit_mode="file",
    )
    provider = XiaomiMiMoAsrProvider(
        settings,
        transport=httpx.MockTransport(handler),
    )

    submitted = asyncio.run(provider.submit(str(audio_path)))

    assert submitted.result is not None
    assert submitted.result.full_text == "小米识别结果。"
    assert submitted.result.segments[0].end_ms == 1_250
    assert captured["authorization"] == "Bearer mimo-test-key"
    payload = captured["payload"]
    assert payload["model"] == "mimo-v2.5-asr"
    audio_data = payload["messages"][0]["content"][0]["input_audio"]["data"]
    assert audio_data.startswith("data:audio/wav;base64,")
    assert payload["asr_options"] == {"language": "auto"}
    assert build_asr_provider(settings, transport=httpx.MockTransport(handler)).provider == (
        "xiaomi_mimo"
    )


def test_xiaomi_mimo_asr_accepts_token_plan_cn_endpoint(tmp_path: Path) -> None:
    audio_path = tmp_path / "question.wav"
    audio_path.write_bytes(b"RIFF-safe-test-audio")
    settings = _settings(
        asr_provider="xiaomi_mimo",
        asr_model="mimo-v2.5-asr",
        asr_endpoint="https://token-plan-cn.xiaomimimo.com/v1/chat/completions",
        asr_api_key=None,
        asr_api_secret=None,
        mimo_api_key=SecretStr("mimo-token-plan-test-key"),
        asr_synchronous=True,
        asr_submit_mode="file",
    )

    provider = XiaomiMiMoAsrProvider(settings)

    assert provider.endpoint == settings.asr_endpoint


def test_mimo_asr_maps_payment_required_without_provider_body(tmp_path: Path) -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            402,
            json={"message": "private MiMo billing detail must not reach the client"},
        )

    audio_path = tmp_path / "mimo-payment-required.wav"
    audio_path.write_bytes(b"RIFF-safe-test-audio")
    settings = _settings(
        asr_provider="mimo_asr",
        asr_model="mimo-v2.5-asr",
        asr_endpoint="https://api.xiaomimimo.com/v1/chat/completions",
        asr_api_key=SecretStr("mimo-test-key"),
        asr_api_secret=None,
        asr_synchronous=True,
        asr_submit_mode="file",
    )
    provider = MimoAsrProvider(settings, transport=httpx.MockTransport(handler))

    with pytest.raises(AsrProviderError) as raised:
        asyncio.run(provider.submit(str(audio_path)))

    assert raised.value.code == "ASR_ACCOUNT_ARREARAGE"
    assert raised.value.retryable is False
    assert "billing detail" not in raised.value.safe_message


def test_mimo_asr_accepts_the_official_token_plan_host() -> None:
    settings = _settings(
        asr_provider="mimo_asr",
        asr_model="mimo-v2.5-asr",
        asr_endpoint="https://token-plan-cn.xiaomimimo.com/v1/chat/completions",
        asr_api_key=SecretStr("mimo-test-key"),
        asr_api_secret=None,
        asr_synchronous=True,
        asr_submit_mode="file",
    )

    provider = MimoAsrProvider(settings)

    assert provider.provider == "mimo_asr"


def test_provider_errors_and_logs_never_expose_credentials(tmp_path: Path) -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(401, json={"message": "bad key"})

    audio_path = tmp_path / "auth.wav"
    audio_path.write_bytes(b"RIFF-auth-test")
    settings = _settings()
    provider = HttpAsrProvider(
        settings,
        transport=httpx.MockTransport(handler),
    )
    with pytest.raises(AsrProviderError) as raised:
        asyncio.run(provider.submit(str(audio_path)))
    assert raised.value.code == "ASR_AUTH_FAILED"
    assert raised.value.retryable is False
    assert "api-key-must-not-leak" not in raised.value.safe_message
    assert "api-secret-must-not-leak" not in repr(settings)

    redacted = redact_sensitive(
        "Authorization: Bearer top-secret "
        "https://example.test/audio?signature=signed-secret&token=token-secret "
        "OSSAccessKeyId=temporary-access&policy=temporary-policy"
    )
    assert "top-secret" not in redacted
    assert "signed-secret" not in redacted
    assert "token-secret" not in redacted
    assert "temporary-access" not in redacted
    assert "temporary-policy" not in redacted
    assert redacted.count("[REDACTED]") == 5


def test_signed_audio_urls_expire_and_are_tamper_evident() -> None:
    settings = _settings(
        asr_submit_mode="url",
        asr_public_base_url="https://vault.example.test",
        asr_url_signing_secret=SecretStr("url-signing-secret"),
        asr_signed_url_ttl_seconds=120,
    )
    audio_id = __import__("uuid").uuid4()
    now = datetime(2026, 7, 31, 8, 0, tzinfo=UTC)
    url = create_signed_audio_url(settings, audio_id=audio_id, now=now)
    query = httpx.URL(url).params
    expires = int(query["expires"])
    signature = query["signature"]
    assert verify_signed_audio_url(
        settings,
        audio_id=audio_id,
        expires=expires,
        signature=signature,
        now=now,
    )
    assert not verify_signed_audio_url(
        settings,
        audio_id=audio_id,
        expires=expires,
        signature="0" * 64,
        now=now,
    )
    assert not verify_signed_audio_url(
        settings,
        audio_id=audio_id,
        expires=expires,
        signature=signature,
        now=now + timedelta(seconds=121),
    )


def test_dashscope_fun_asr_uses_async_url_protocol_and_normalizes_result() -> None:
    task_queries = 0
    seen_result_authorization: str | None = "not-requested"

    async def handler(request: httpx.Request) -> httpx.Response:
        nonlocal task_queries, seen_result_authorization
        if request.url.host == "dashscope.aliyuncs.com" and request.method == "POST":
            assert request.headers["Authorization"] == "Bearer api-key-must-not-leak"
            assert request.headers["X-DashScope-Async"] == "enable"
            assert "X-API-Secret" not in request.headers
            assert "Idempotency-Key" not in request.headers
            body = json.loads(request.content)
            assert body == {
                "model": "fun-asr",
                "input": {
                    "file_urls": [
                        "https://vault.example.test/api/v1/asr/audio/example"
                    ]
                },
                "parameters": {"channel_id": [0]},
            }
            return httpx.Response(
                200,
                json={
                    "request_id": "dashscope-submit-request",
                    "output": {
                        "task_id": "dashscope-task-001",
                        "task_status": "PENDING",
                    },
                },
            )
        if request.url.host == "dashscope.aliyuncs.com":
            task_queries += 1
            if task_queries == 1:
                return httpx.Response(
                    200,
                    json={
                        "request_id": "dashscope-status-request",
                        "output": {
                            "task_id": "dashscope-task-001",
                            "task_status": "RUNNING",
                        },
                    },
                )
            return httpx.Response(
                200,
                json={
                    "request_id": "dashscope-result-request",
                    "output": {
                        "task_id": "dashscope-task-001",
                        "task_status": "SUCCEEDED",
                        "results": [
                            {
                                "subtask_status": "SUCCEEDED",
                                "transcription_url": (
                                    "https://dashscope-result.example.test/result.json"
                                ),
                            }
                        ],
                    },
                },
            )
        seen_result_authorization = request.headers.get("Authorization")
        return httpx.Response(
            200,
            json={
                "transcripts": [
                    {
                        "text": "你好。欢迎。",
                        "sentences": [
                            {
                                "begin_time": 100,
                                "end_time": 900,
                                "text": "你好。",
                                "speaker_id": 0,
                            },
                            {
                                "begin_time": 900,
                                "end_time": 1500,
                                "text": "欢迎。",
                                "speaker_id": 1,
                            },
                        ],
                    }
                ]
            },
        )

    settings = _settings(
        asr_provider="aliyun_fun_asr",
        asr_api_secret=SecretStr("must-not-be-sent"),
        asr_endpoint=(
            "https://dashscope.aliyuncs.com/api/v1/services/audio/asr/transcription"
        ),
        asr_region="cn-beijing",
        asr_submit_mode="url",
        asr_public_base_url="https://vault.example.test",
        asr_url_signing_secret=SecretStr("signed-url-secret"),
        asr_status_endpoint_template=(
            "https://dashscope.aliyuncs.com/api/v1/tasks/{provider_job_id}"
        ),
        asr_time_unit="milliseconds",
    )
    provider = build_asr_provider(
        settings,
        transport=httpx.MockTransport(handler),
    )
    assert isinstance(provider, DashScopeFunAsrProvider)

    async def exercise() -> None:
        assert provider is not None
        submitted = await provider.submit(
            "unused.wav",
            idempotency_key="not-supported-by-dashscope",
            source_url="https://vault.example.test/api/v1/asr/audio/example",
        )
        assert submitted.provider_job_id == "dashscope-task-001"
        assert submitted.provider_status == "PENDING"
        status = await provider.get_status(submitted.provider_job_id)
        assert status.state == ProviderJobState.RUNNING
        result = await provider.get_result(submitted.provider_job_id)
        assert result.request_id == "dashscope-result-request"
        assert result.full_text == "你好。欢迎。"
        assert [(segment.start_ms, segment.end_ms) for segment in result.segments] == [
            (100, 900),
            (900, 1_500),
        ]
        assert [segment.speaker for segment in result.segments] == ["0", "1"]
        assert [segment.provider_segment_id for segment in result.segments] == [
            "0:0",
            "0:1",
        ]

    asyncio.run(exercise())
    assert seen_result_authorization is None


def test_dashscope_fun_asr_treats_failed_only_subtasks_as_failed() -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "request_id": "dashscope-failed-request",
                "output": {
                    "task_id": "dashscope-task-failed",
                    "task_status": "SUCCEEDED",
                    "results": [
                        {
                            "subtask_status": "FAILED",
                            "code": "FILE_DOWNLOAD_FAILED",
                            "message": "signed URL expired",
                        }
                    ],
                },
            },
        )

    settings = _settings(
        asr_provider="aliyun_fun_asr",
        asr_endpoint=(
            "https://dashscope.aliyuncs.com/api/v1/services/audio/asr/transcription"
        ),
        asr_submit_mode="url",
        asr_public_base_url="https://vault.example.test",
        asr_url_signing_secret=SecretStr("signed-url-secret"),
        asr_status_endpoint_template=(
            "https://dashscope.aliyuncs.com/api/v1/tasks/{provider_job_id}"
        ),
        asr_time_unit="milliseconds",
    )
    provider = DashScopeFunAsrProvider(
        settings,
        transport=httpx.MockTransport(handler),
    )
    status = asyncio.run(provider.get_status("dashscope-task-failed"))
    assert status.state == ProviderJobState.FAILED
    assert status.provider_status == "SUCCEEDED:FAILED"


def test_dashscope_fun_asr_streams_local_file_through_temporary_oss(
    tmp_path: Path,
) -> None:
    seen_object_key: str | None = None

    async def handler(request: httpx.Request) -> httpx.Response:
        nonlocal seen_object_key
        if request.method == "GET":
            assert request.url.path == "/api/v1/uploads"
            assert dict(request.url.params) == {
                "action": "getPolicy",
                "model": "fun-asr",
            }
            assert request.headers["Authorization"] == "Bearer api-key-must-not-leak"
            return httpx.Response(
                200,
                json={
                    "request_id": "temporary-policy-request",
                    "data": {
                        "policy": "temporary-policy-secret",
                        "signature": "temporary-signature-secret",
                        "upload_dir": "dashscope-instant/account/date/task",
                        "upload_host": (
                            "https://dashscope-file-test.oss-cn-beijing.aliyuncs.com"
                        ),
                        "expire_in_seconds": 300,
                        "max_file_size_mb": "100",
                        "capacity_limit_mb": 1000,
                        "oss_access_key_id": "temporary-access-key-id",
                        "x_oss_object_acl": "private",
                        "x_oss_forbid_overwrite": "true",
                    },
                },
            )
        if request.url.host == "dashscope-file-test.oss-cn-beijing.aliyuncs.com":
            assert "Authorization" not in request.headers
            body = request.content
            assert b'temporary-policy-secret' in body
            assert b'temporary-signature-secret' in body
            assert b'RIFF-temporary-upload' in body
            key_marker = b'name="key"\r\n\r\n'
            key_start = body.index(key_marker) + len(key_marker)
            key_end = body.index(b"\r\n", key_start)
            seen_object_key = body[key_start:key_end].decode("utf-8")
            assert seen_object_key.startswith(
                "dashscope-instant/account/date/task/"
            )
            assert seen_object_key.endswith(".wav")
            assert body.rfind(b'name="file"') > body.rfind(b'name="key"')
            return httpx.Response(200)
        assert request.method == "POST"
        assert request.headers["X-DashScope-Async"] == "enable"
        assert request.headers["X-DashScope-OssResourceResolve"] == "enable"
        request_body = json.loads(request.content)
        assert request_body["input"]["file_urls"] == [f"oss://{seen_object_key}"]
        return httpx.Response(
            200,
            json={
                "request_id": "temporary-submit-request",
                "output": {
                    "task_id": "temporary-task-001",
                    "task_status": "PENDING",
                },
            },
        )

    audio_path = tmp_path / "temporary.wav"
    audio_path.write_bytes(b"RIFF-temporary-upload")
    settings = _settings(
        asr_provider="aliyun_fun_asr",
        asr_endpoint=(
            "https://dashscope.aliyuncs.com/api/v1/services/audio/asr/transcription"
        ),
        asr_region="cn-beijing",
        asr_submit_mode="dashscope_temp",
        asr_upload_endpoint="https://dashscope.aliyuncs.com/api/v1/uploads",
        asr_status_endpoint_template=(
            "https://dashscope.aliyuncs.com/api/v1/tasks/{provider_job_id}"
        ),
        asr_time_unit="milliseconds",
    )
    provider = DashScopeFunAsrProvider(
        settings,
        transport=httpx.MockTransport(handler),
    )

    async def exercise() -> None:
        source_url = await provider.prepare_audio_source(str(audio_path))
        assert source_url is not None
        assert source_url.startswith("oss://dashscope-instant/")
        submitted = await provider.submit(
            str(audio_path),
            source_url=source_url,
        )
        assert submitted.provider_job_id == "temporary-task-001"

    asyncio.run(exercise())


def test_dashscope_temporary_upload_network_timeout_is_retryable(
    tmp_path: Path,
) -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectTimeout("injected timeout", request=request)

    audio_path = tmp_path / "timeout.wav"
    audio_path.write_bytes(b"RIFF-timeout")
    settings = _settings(
        asr_provider="aliyun_fun_asr",
        asr_submit_mode="dashscope_temp",
        asr_upload_endpoint="https://dashscope.aliyuncs.com/api/v1/uploads",
        asr_status_endpoint_template=(
            "https://dashscope.aliyuncs.com/api/v1/tasks/{provider_job_id}"
        ),
    )
    provider = DashScopeFunAsrProvider(
        settings,
        transport=httpx.MockTransport(handler),
    )
    with pytest.raises(AsrProviderError) as raised:
        asyncio.run(provider.prepare_audio_source(str(audio_path)))
    assert raised.value.code == "ASR_TEMPORARY_UNAVAILABLE"
    assert raised.value.retryable is True
    assert raised.value.provider_status == "source_upload_failed"
    assert "api-key-must-not-leak" not in raised.value.safe_message


def test_dashscope_temporary_upload_rejects_provider_size_limit(
    tmp_path: Path,
) -> None:
    requests = 0

    async def handler(request: httpx.Request) -> httpx.Response:
        nonlocal requests
        requests += 1
        return httpx.Response(
            200,
            json={
                "request_id": "size-policy-request",
                "data": {
                    "policy": "temporary-policy",
                    "signature": "temporary-signature",
                    "upload_dir": "dashscope-instant/account/task",
                    "upload_host": (
                        "https://dashscope-file-test.oss-cn-beijing.aliyuncs.com"
                    ),
                    "expire_in_seconds": 300,
                    "max_file_size_mb": 1,
                    "capacity_limit_mb": 1000,
                    "oss_access_key_id": "temporary-access-key",
                    "x_oss_object_acl": "private",
                    "x_oss_forbid_overwrite": "true",
                },
            },
        )

    audio_path = tmp_path / "oversized.wav"
    audio_path.write_bytes(b"R" * (1024 * 1024 + 1))
    settings = _settings(
        asr_provider="aliyun_fun_asr",
        asr_submit_mode="dashscope_temp",
        asr_upload_endpoint="https://dashscope.aliyuncs.com/api/v1/uploads",
        asr_status_endpoint_template=(
            "https://dashscope.aliyuncs.com/api/v1/tasks/{provider_job_id}"
        ),
    )
    provider = DashScopeFunAsrProvider(
        settings,
        transport=httpx.MockTransport(handler),
    )
    with pytest.raises(AsrProviderError) as raised:
        asyncio.run(provider.prepare_audio_source(str(audio_path)))
    assert raised.value.code == "ASR_PERMANENT_FAILURE"
    assert raised.value.retryable is False
    assert requests == 1


@pytest.mark.parametrize(
    ("http_status", "error_code", "retryable"),
    [
        (400, "ASR_PERMANENT_FAILURE", False),
        (429, "ASR_RATE_LIMITED", True),
        (503, "ASR_TEMPORARY_UNAVAILABLE", True),
    ],
)
def test_provider_http_errors_map_to_project_codes(
    tmp_path: Path,
    http_status: int,
    error_code: str,
    retryable: bool,
) -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(http_status, json={"message": "provider error"})

    audio_path = tmp_path / f"http-{http_status}.wav"
    audio_path.write_bytes(b"RIFF-http-error")
    provider = HttpAsrProvider(
        _settings(),
        transport=httpx.MockTransport(handler),
    )
    with pytest.raises(AsrProviderError) as raised:
        asyncio.run(provider.submit(str(audio_path)))
    assert raised.value.code == error_code
    assert raised.value.retryable is retryable


def test_provider_maps_dashscope_arrearage_without_exposing_provider_body(
    tmp_path: Path,
) -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            400,
            json={
                "code": "Arrearage",
                "message": "provider account detail must not reach the client",
            },
        )

    audio_path = tmp_path / "arrearage.wav"
    audio_path.write_bytes(b"RIFF-arrearage")
    provider = HttpAsrProvider(
        _settings(),
        transport=httpx.MockTransport(handler),
    )
    with pytest.raises(AsrProviderError) as raised:
        asyncio.run(provider.submit(str(audio_path)))
    assert raised.value.code == "ASR_ACCOUNT_ARREARAGE"
    assert raised.value.retryable is False
    assert "provider account detail" not in raised.value.safe_message
