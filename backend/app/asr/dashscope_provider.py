from __future__ import annotations

import time
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any
from urllib.parse import urlparse
from uuid import uuid4

import httpx

from app.asr.base import (
    AsrProviderError,
    AsrResult,
    AsrSegment,
    AsrStatusResult,
    AsrSubmitResult,
    ProviderJobState,
)
from app.asr.http_provider import (
    HttpAsrProvider,
    _lookup,
    _provider_state,
    _safe_identifier,
)
from app.core.config import Settings
from app.core.security import safe_error_message


class DashScopeFunAsrProvider(HttpAsrProvider):
    """Alibaba Cloud Model Studio adapter for asynchronous Fun-ASR jobs."""

    def __init__(self, settings: Settings, **kwargs: Any) -> None:
        super().__init__(settings, **kwargs)
        if settings.asr_submit_mode not in {"url", "dashscope_temp"}:
            raise ValueError(
                "DashScope Fun-ASR requires URL or temporary OSS submission"
            )
        if settings.asr_synchronous:
            raise ValueError("DashScope Fun-ASR recording transcription is asynchronous")
        if settings.asr_status_endpoint_template is None:
            raise ValueError("DashScope Fun-ASR requires ASR_STATUS_ENDPOINT_TEMPLATE")
        if (
            settings.asr_submit_mode == "dashscope_temp"
            and settings.asr_upload_endpoint is None
        ):
            raise ValueError(
                "DashScope temporary OSS mode requires ASR_UPLOAD_ENDPOINT"
            )
        self.model = settings.asr_model
        self.upload_endpoint = settings.asr_upload_endpoint

    def _headers(
        self,
        *,
        idempotency_key: str | None = None,
        asynchronous: bool = False,
    ) -> dict[str, str]:
        del idempotency_key
        assert self.api_key is not None
        headers = {
            "Accept": "application/json",
            "Authorization": f"Bearer {self.api_key.get_secret_value()}",
        }
        if asynchronous:
            headers["Content-Type"] = "application/json"
            headers["X-DashScope-Async"] = "enable"
        return headers

    async def prepare_audio_source(
        self,
        audio_file: str,
        *,
        source_url: str | None = None,
    ) -> str | None:
        if self.submit_mode != "dashscope_temp":
            return source_url
        path = Path(audio_file)
        try:
            return await self._upload_temporary_file(path)
        except AsrProviderError as exc:
            raise AsrProviderError(
                code=exc.code,
                safe_message=exc.safe_message,
                retryable=exc.retryable,
                provider_status="source_upload_failed",
                request_id=exc.request_id,
                duration_ms=exc.duration_ms,
            ) from exc

    async def _upload_temporary_file(self, path: Path) -> str:
        assert self.upload_endpoint is not None
        credential_headers = self._headers()
        credential_headers["Content-Type"] = "application/json"
        payload, request_id, credential_duration_ms = await self._request(
            "GET",
            self.upload_endpoint,
            headers=credential_headers,
            params={"action": "getPolicy", "model": self.model},
        )
        data = _lookup(payload, "data")
        if not isinstance(data, Mapping):
            raise self._temporary_upload_error(
                "DashScope 临时上传凭证响应缺少 data",
                request_id=request_id,
                duration_ms=credential_duration_ms,
            )
        policy = self._credential_value(data, "policy")
        signature = self._credential_value(data, "signature")
        upload_dir = self._credential_value(data, "upload_dir")
        upload_host = self._credential_value(data, "upload_host")
        access_key_id = self._credential_value(data, "oss_access_key_id")
        object_acl = self._credential_value(data, "x_oss_object_acl")
        forbid_overwrite = self._credential_value(
            data,
            "x_oss_forbid_overwrite",
        )
        self._validate_upload_host(upload_host)
        if upload_dir.startswith("/") or ".." in upload_dir.split("/"):
            raise self._temporary_upload_error(
                "DashScope 临时上传目录无效",
                request_id=request_id,
                duration_ms=credential_duration_ms,
            )
        maximum_size_mb = self._positive_integer(
            _lookup(data, "max_file_size_mb"),
            field="max_file_size_mb",
            request_id=request_id,
            duration_ms=credential_duration_ms,
        )
        try:
            file_size = path.stat().st_size  # noqa: ASYNC240 - metadata-only lookup
        except OSError as exc:
            raise AsrProviderError(
                code="AUDIO_NOT_FOUND",
                safe_message="关联音频文件不存在或无法读取",
                retryable=False,
                provider_status="source_upload_failed",
                request_id=request_id,
                duration_ms=credential_duration_ms,
            ) from exc
        if file_size > maximum_size_mb * 1024 * 1024:
            raise AsrProviderError(
                code="ASR_PERMANENT_FAILURE",
                safe_message="音频超过 DashScope 临时空间允许的文件大小",
                retryable=False,
                provider_status="source_upload_failed",
                request_id=request_id,
                duration_ms=credential_duration_ms,
            )
        suffix = path.suffix.lower() if path.suffix else ".wav"
        object_key = f"{upload_dir.rstrip('/')}/{uuid4().hex}{suffix}"
        await self._post_temporary_file(
            upload_host=upload_host,
            path=path,
            object_key=object_key,
            access_key_id=access_key_id,
            policy=policy,
            signature=signature,
            object_acl=object_acl,
            forbid_overwrite=forbid_overwrite,
            request_id=request_id,
        )
        return f"oss://{object_key}"

    async def _post_temporary_file(
        self,
        *,
        upload_host: str,
        path: Path,
        object_key: str,
        access_key_id: str,
        policy: str,
        signature: str,
        object_acl: str,
        forbid_overwrite: str,
        request_id: str | None,
    ) -> int:
        started = time.perf_counter()
        try:
            with path.open("rb") as audio_stream:  # noqa: ASYNC230
                async with self.client_factory(
                    timeout=self.timeout,
                    transport=self.transport,
                    follow_redirects=False,
                ) as client:
                    response = await client.post(
                        upload_host,
                        data={
                            "OSSAccessKeyId": access_key_id,
                            "policy": policy,
                            "Signature": signature,
                            "key": object_key,
                            "x-oss-object-acl": object_acl,
                            "x-oss-forbid-overwrite": forbid_overwrite,
                            "success_action_status": "200",
                        },
                        files={
                            "file": (
                                path.name,
                                audio_stream,
                                "audio/wav",
                            )
                        },
                    )
        except OSError as exc:
            raise AsrProviderError(
                code="AUDIO_NOT_FOUND",
                safe_message="关联音频文件不存在或无法读取",
                retryable=False,
                provider_status="source_upload_failed",
                request_id=request_id,
            ) from exc
        except (httpx.TimeoutException, httpx.NetworkError) as exc:
            raise AsrProviderError(
                code="ASR_TEMPORARY_UNAVAILABLE",
                safe_message="DashScope 临时音频上传连接或请求超时",
                retryable=True,
                provider_status="source_upload_failed",
                request_id=request_id,
                duration_ms=max(0, round((time.perf_counter() - started) * 1000)),
            ) from exc
        duration_ms = max(0, round((time.perf_counter() - started) * 1000))
        if response.status_code < 400:
            return duration_ms
        if response.status_code in {403, 408, 409, 429} or response.status_code >= 500:
            code = (
                "ASR_RATE_LIMITED"
                if response.status_code == 429
                else "ASR_TEMPORARY_UNAVAILABLE"
            )
            retryable = True
        else:
            code = "ASR_PERMANENT_FAILURE"
            retryable = False
        raise AsrProviderError(
            code=code,
            safe_message="DashScope 临时音频上传失败",
            retryable=retryable,
            provider_status="source_upload_failed",
            request_id=request_id,
            duration_ms=duration_ms,
        )

    @staticmethod
    def _credential_value(data: Mapping[str, Any], field: str) -> str:
        value = _lookup(data, field)
        if not isinstance(value, str) or not value.strip():
            raise DashScopeFunAsrProvider._temporary_upload_error(
                f"DashScope 临时上传凭证缺少 {field}",
            )
        return value

    @staticmethod
    def _positive_integer(
        value: Any,
        *,
        field: str,
        request_id: str | None,
        duration_ms: int,
    ) -> int:
        try:
            parsed = int(value)
        except (TypeError, ValueError) as exc:
            raise DashScopeFunAsrProvider._temporary_upload_error(
                f"DashScope 临时上传凭证中的 {field} 无效",
                request_id=request_id,
                duration_ms=duration_ms,
            ) from exc
        if parsed <= 0:
            raise DashScopeFunAsrProvider._temporary_upload_error(
                f"DashScope 临时上传凭证中的 {field} 无效",
                request_id=request_id,
                duration_ms=duration_ms,
            )
        return parsed

    @staticmethod
    def _validate_upload_host(upload_host: str) -> None:
        parsed = urlparse(upload_host)
        hostname = parsed.hostname or ""
        if (
            parsed.scheme != "https"
            or parsed.username is not None
            or parsed.password is not None
            or not hostname.endswith(".aliyuncs.com")
        ):
            raise DashScopeFunAsrProvider._temporary_upload_error(
                "DashScope 临时上传地址无效",
            )

    @staticmethod
    def _temporary_upload_error(
        message: str,
        *,
        request_id: str | None = None,
        duration_ms: int | None = None,
    ) -> AsrProviderError:
        return AsrProviderError(
            code="ASR_PERMANENT_FAILURE",
            safe_message=message,
            retryable=False,
            provider_status="source_upload_failed",
            request_id=request_id,
            duration_ms=duration_ms,
        )

    async def submit(
        self,
        audio_file: str,
        *,
        idempotency_key: str | None = None,
        source_url: str | None = None,
    ) -> AsrSubmitResult:
        del audio_file, idempotency_key
        if source_url is None:
            raise AsrProviderError(
                code="ASR_PERMANENT_FAILURE",
                safe_message="DashScope Fun-ASR 提交缺少短期音频访问地址",
                retryable=False,
            )
        resolve_temporary_oss = source_url.startswith("oss://")
        headers = self._headers(asynchronous=True)
        if resolve_temporary_oss:
            headers["X-DashScope-OssResourceResolve"] = "enable"
        payload, request_id, call_duration_ms = await self._request(
            "POST",
            self.endpoint,
            headers=headers,
            json={
                "model": self.model,
                "input": {"file_urls": [source_url]},
                "parameters": {"channel_id": [0]},
            },
        )
        provider_job_id = _safe_identifier(
            _lookup(payload, "output.task_id"),
            field="provider_job_id",
        )
        provider_status, _ = _provider_state(
            _lookup(payload, "output.task_status")
        )
        return AsrSubmitResult(
            provider=self.provider,
            provider_job_id=provider_job_id,
            provider_status=provider_status,
            request_id=request_id,
            duration_ms=call_duration_ms,
        )

    async def _query_task(
        self,
        provider_job_id: str,
    ) -> tuple[dict[str, Any], str | None, int]:
        return await self._request(
            "GET",
            self._job_url(
                self.status_endpoint_template,
                provider_job_id,
                "",
            ),
            headers=self._headers(),
        )

    @staticmethod
    def _task_state(payload: Mapping[str, Any]) -> tuple[str, ProviderJobState]:
        provider_status, state = _provider_state(
            _lookup(payload, "output.task_status")
        )
        if state != ProviderJobState.SUCCEEDED:
            return provider_status, state
        raw_results = _lookup(payload, "output.results")
        if not isinstance(raw_results, Sequence) or isinstance(
            raw_results,
            str | bytes | bytearray,
        ):
            return provider_status, state
        subtask_statuses = [
            str(status)
            for item in raw_results
            if isinstance(item, Mapping)
            and (status := _lookup(item, "subtask_status")) is not None
        ]
        if subtask_statuses and not any(
            _provider_state(status)[1] == ProviderJobState.SUCCEEDED
            for status in subtask_statuses
        ):
            combined = safe_error_message(
                f"{provider_status}:{','.join(subtask_statuses)}",
                maximum_length=255,
            )
            return combined, ProviderJobState.FAILED
        return provider_status, state

    async def get_status(self, provider_job_id: str) -> AsrStatusResult:
        payload, request_id, call_duration_ms = await self._query_task(
            provider_job_id
        )
        provider_status, state = self._task_state(payload)
        return AsrStatusResult(
            provider=self.provider,
            provider_job_id=provider_job_id,
            provider_status=provider_status,
            state=state,
            request_id=request_id,
            duration_ms=call_duration_ms,
        )

    async def get_result(self, provider_job_id: str) -> AsrResult:
        task_payload, request_id, status_duration_ms = await self._query_task(
            provider_job_id
        )
        provider_status, state = self._task_state(task_payload)
        if state != ProviderJobState.SUCCEEDED:
            raise AsrProviderError(
                code="ASR_PERMANENT_FAILURE",
                safe_message="DashScope Fun-ASR 任务尚未产生可读取的成功结果",
                retryable=state in {
                    ProviderJobState.QUEUED,
                    ProviderJobState.RUNNING,
                },
                provider_status=provider_status,
                request_id=request_id,
                duration_ms=status_duration_ms,
            )
        result_url = self._transcription_url(task_payload)
        result_payload, result_request_id, result_duration_ms = await self._request(
            "GET",
            result_url,
            headers={"Accept": "application/json"},
        )
        return self._normalize_dashscope_result(
            result_payload,
            provider_job_id=provider_job_id,
            provider_status=provider_status,
            request_id=request_id or result_request_id,
            call_duration_ms=status_duration_ms + result_duration_ms,
        )

    @staticmethod
    def _transcription_url(payload: Mapping[str, Any]) -> str:
        raw_results = _lookup(payload, "output.results")
        if not isinstance(raw_results, Sequence) or isinstance(
            raw_results,
            str | bytes | bytearray,
        ):
            raw_results = ()
        result_url = next(
            (
                _lookup(item, "transcription_url")
                for item in raw_results
                if isinstance(item, Mapping)
                and _lookup(item, "subtask_status") == "SUCCEEDED"
                and _lookup(item, "transcription_url") is not None
            ),
            None,
        )
        if not isinstance(result_url, str):
            raise AsrProviderError(
                code="ASR_PERMANENT_FAILURE",
                safe_message="DashScope Fun-ASR 成功响应缺少结果下载地址",
                retryable=False,
            )
        parsed = urlparse(result_url)
        if parsed.scheme != "https" or not parsed.hostname or parsed.username:
            raise AsrProviderError(
                code="ASR_PERMANENT_FAILURE",
                safe_message="DashScope Fun-ASR 返回了无效的结果下载地址",
                retryable=False,
            )
        return result_url

    def _normalize_dashscope_result(
        self,
        payload: Mapping[str, Any],
        *,
        provider_job_id: str,
        provider_status: str,
        request_id: str | None,
        call_duration_ms: int,
    ) -> AsrResult:
        raw_transcripts = _lookup(payload, "transcripts")
        if not isinstance(raw_transcripts, Sequence) or isinstance(
            raw_transcripts,
            str | bytes | bytearray,
        ):
            raw_transcripts = ()
        indexed_segments: list[tuple[int, int, int, AsrSegment]] = []
        transcript_texts: list[str] = []
        for transcript_index, transcript in enumerate(raw_transcripts):
            if not isinstance(transcript, Mapping):
                continue
            transcript_text = str(_lookup(transcript, "text") or "")
            if transcript_text.strip():
                transcript_texts.append(transcript_text)
            raw_sentences = _lookup(transcript, "sentences")
            if not isinstance(raw_sentences, Sequence) or isinstance(
                raw_sentences,
                str | bytes | bytearray,
            ):
                continue
            for sentence_index, sentence in enumerate(raw_sentences):
                if not isinstance(sentence, Mapping):
                    continue
                text = str(_lookup(sentence, "text") or "")
                if not text.strip():
                    continue
                start_ms = self._to_ms(
                    _lookup(sentence, "begin_time"),
                    field="start_ms",
                )
                end_ms = self._to_ms(
                    _lookup(sentence, "end_time"),
                    field="end_ms",
                )
                if start_ms < 0 or end_ms <= start_ms:
                    raise AsrProviderError(
                        code="ASR_PERMANENT_FAILURE",
                        safe_message="DashScope Fun-ASR 返回了无效的分段时间范围",
                        retryable=False,
                        provider_status=provider_status,
                        request_id=request_id,
                    )
                speaker_id = _lookup(sentence, "speaker_id")
                indexed_segments.append(
                    (
                        start_ms,
                        transcript_index,
                        sentence_index,
                        AsrSegment(
                            start_ms=start_ms,
                            end_ms=end_ms,
                            text=text,
                            speaker=(
                                safe_error_message(
                                    str(speaker_id),
                                    maximum_length=255,
                                )
                                if speaker_id is not None
                                else None
                            ),
                            confidence=None,
                            provider_segment_id=(
                                f"{transcript_index}:{sentence_index}"
                            ),
                        ),
                    )
                )
        indexed_segments.sort(key=lambda item: item[:3])
        segments = tuple(item[3] for item in indexed_segments)
        if not segments:
            raise AsrProviderError(
                code="ASR_PERMANENT_FAILURE",
                safe_message="DashScope Fun-ASR 返回了空逐字稿或无有效分段",
                retryable=False,
                provider_status=provider_status,
                request_id=request_id,
            )
        full_text = "".join(item.text for item in segments)
        provider_full_text = "".join(transcript_texts)
        if provider_full_text and provider_full_text != full_text:
            full_text = "".join(item.text for item in segments)
        return AsrResult(
            provider=self.provider,
            provider_job_id=provider_job_id,
            provider_status=provider_status,
            full_text=full_text,
            segments=segments,
            request_id=request_id,
            duration_ms=call_duration_ms,
        )
