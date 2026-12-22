from __future__ import annotations

from datetime import UTC, datetime
from typing import Any, Generic, Literal, TypeVar

from fastapi import Request
from pydantic import BaseModel, ConfigDict

T = TypeVar("T")


class ResponseMeta(BaseModel):
    request_id: str
    timestamp: datetime
    api_version: str = "v1"


class SuccessResponse(BaseModel, Generic[T]):
    model_config = ConfigDict(extra="forbid")

    success: Literal[True] = True
    data: T
    meta: ResponseMeta


class ErrorItem(BaseModel):
    model_config = ConfigDict(extra="allow")

    field: str | None = None
    message: str | None = None
    type: str | None = None


class ErrorBody(BaseModel):
    code: str
    message: str
    details: list[dict[str, Any]] | dict[str, Any] | None = None
    retryable: bool = False


class ErrorResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    success: Literal[False] = False
    error: ErrorBody
    meta: ResponseMeta


def response_meta(request: Request) -> ResponseMeta:
    request_id = getattr(request.state, "request_id", "unknown")
    return ResponseMeta(
        request_id=request_id,
        timestamp=datetime.now(UTC),
    )


def ok(request: Request, data: T) -> SuccessResponse[T]:
    return SuccessResponse(data=data, meta=response_meta(request))


COMMON_ERROR_RESPONSES: dict[int | str, dict[str, Any]] = {
    400: {"model": ErrorResponse, "description": "请求语义错误"},
    401: {"model": ErrorResponse, "description": "身份信息缺失或无效"},
    403: {"model": ErrorResponse, "description": "权限不足"},
    404: {"model": ErrorResponse, "description": "资源不存在"},
    409: {"model": ErrorResponse, "description": "资源状态或幂等键冲突"},
    422: {"model": ErrorResponse, "description": "请求字段校验失败"},
    500: {"model": ErrorResponse, "description": "未预期的服务端错误"},
    503: {"model": ErrorResponse, "description": "依赖服务暂不可用"},
}

COMMON_ERROR_RESPONSES.update(
    {
        502: {"model": ErrorResponse, "description": "Upstream ASR service error"},
        504: {"model": ErrorResponse, "description": "Upstream ASR service timeout"},
    }
)
