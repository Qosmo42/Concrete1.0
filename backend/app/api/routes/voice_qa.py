from __future__ import annotations

import re
import secrets
import time
from datetime import UTC, datetime, timedelta
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, Header, Request, Response, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import (
    get_access_context,
    get_runtime_settings,
    get_session,
    require_idempotency_key,
)
from app.core.config import Settings
from app.core.errors import AppError
from app.core.responses import COMMON_ERROR_RESPONSES, SuccessResponse, ok
from app.schemas.digital_avatar import DigitalAvatarTokenStatusRead
from app.schemas.voice_qa import (
    VoiceQaCancelRead,
    VoiceQaRetryRead,
    VoiceQaSessionCreate,
    VoiceQaSessionDetailRead,
    VoiceQaSessionMutationRead,
    VoiceQaSessionRead,
    VoiceQaTextQuestionCreate,
    VoiceQaTurnMutationRead,
    VoiceQaTurnRead,
)
from app.services.access import AccessContext
from app.services.digital_avatar_auth import DigitalAvatarClaims
from app.services.voice_audio import validate_answer_wav
from app.services.voice_qa import VoiceQaService
from app.services.voice_qa_storage import VoiceQaStorage

router = APIRouter(prefix="/voice-qa", tags=["voice-qa"])
service = VoiceQaService()
_RANGE = re.compile(r"^bytes=(\d*)-(\d*)$")


def _avatar_claims(request: Request) -> DigitalAvatarClaims | None:
    value = getattr(request.state, "digital_avatar_claims", None)
    return value if isinstance(value, DigitalAvatarClaims) else None


def _require_avatar_session(request: Request, session_id: UUID) -> None:
    claims = _avatar_claims(request)
    if claims is not None:
        request.app.state.digital_avatar_tokens.require_voice_session(claims, session_id)


def _validate_avatar_create_scope(
    request: Request, payload: VoiceQaSessionCreate
) -> DigitalAvatarClaims | None:
    claims = _avatar_claims(request)
    if claims is None:
        return None
    if (
        payload.project_id != claims.project_id
        or payload.authorization_profile_id != claims.authorization_profile_id
        or not payload.external_mode
    ):
        raise AppError(
            code="DIGITAL_AVATAR_SCOPE_DENIED",
            message="The voice session does not match the digital avatar authorization.",
            status_code=403,
        )
    return claims


@router.get(
    "/avatar-token",
    response_model=SuccessResponse[DigitalAvatarTokenStatusRead],
    responses=COMMON_ERROR_RESPONSES,
)
async def validate_digital_avatar_token(
    request: Request,
    _context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[DigitalAvatarTokenStatusRead]:
    claims = _avatar_claims(request)
    if claims is None:
        raise AppError(
            code="DIGITAL_AVATAR_TOKEN_REQUIRED",
            message="A digital avatar token is required.",
            status_code=401,
        )
    return ok(
        request,
        DigitalAvatarTokenStatusRead(
            expires_at=datetime.now(UTC)
            + timedelta(
                seconds=max(0, claims.expires_at_monotonic - time.monotonic())
            ),
            project_id=claims.project_id,
            authorization_profile_id=claims.authorization_profile_id,
            authorization_profile_version=claims.authorization_profile_version,
            runtime_id=claims.runtime_id,
            issued_at=claims.issued_at,
            expires_at=claims.expires_at,
        ),
    )


@router.post(
    "/sessions",
    response_model=SuccessResponse[VoiceQaSessionRead],
    status_code=status.HTTP_201_CREATED,
    responses=COMMON_ERROR_RESPONSES,
)
async def create_voice_qa_session(
    payload: VoiceQaSessionCreate,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[VoiceQaSessionRead]:
    claims = _validate_avatar_create_scope(request, payload)
    created = await service.create_session(session, context=context, payload=payload)
    if claims is not None:
        request.app.state.digital_avatar_tokens.bind_voice_session(claims, created.id)
    return ok(request, VoiceQaSessionRead.model_validate(created))


@router.get(
    "/sessions/{session_id}",
    response_model=SuccessResponse[VoiceQaSessionDetailRead],
    responses=COMMON_ERROR_RESPONSES,
)
async def get_voice_qa_session(
    session_id: UUID,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[VoiceQaSessionDetailRead]:
    _require_avatar_session(request, session_id)
    result = await service.get_session(session, context=context, session_id=session_id)
    recent_turns = await service.get_recent_turns(session, session_id=session_id)
    session_data = VoiceQaSessionRead.model_validate(result).model_dump()
    return ok(
        request,
        VoiceQaSessionDetailRead(
            **session_data,
            recent_turns=[service.to_read(turn) for turn in recent_turns],
        ),
    )


@router.post(
    "/sessions/{session_id}/end",
    response_model=SuccessResponse[VoiceQaSessionMutationRead],
    responses=COMMON_ERROR_RESPONSES,
)
async def end_voice_qa_session(
    session_id: UUID,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
    settings: Settings = Depends(get_runtime_settings),
) -> SuccessResponse[VoiceQaSessionMutationRead]:
    _require_avatar_session(request, session_id)
    result, replayed = await service.end_session(
        session,
        context=context,
        session_id=session_id,
        storage=VoiceQaStorage(settings),
    )
    return ok(
        request,
        VoiceQaSessionMutationRead(
            session=VoiceQaSessionRead.model_validate(result),
            idempotent_replay=replayed,
        ),
    )


@router.post(
    "/sessions/{session_id}/turns",
    response_model=SuccessResponse[VoiceQaTurnMutationRead],
    status_code=status.HTTP_201_CREATED,
    responses=COMMON_ERROR_RESPONSES,
)
async def create_voice_qa_turn(
    session_id: UUID,
    request: Request,
    response: Response,
    file: Annotated[UploadFile, File(description="WAV voice question")],
    sha256_value: Annotated[
        str,
        Form(alias="sha256", min_length=64, max_length=64, pattern=r"^[0-9a-f]{64}$"),
    ],
    client_duration_ms: Annotated[int, Form(ge=1, le=60_000)],
    client_version: Annotated[str, Form(min_length=1, max_length=64)],
    idempotency_key: str = Depends(require_idempotency_key),
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
    settings: Settings = Depends(get_runtime_settings),
) -> SuccessResponse[VoiceQaTurnMutationRead]:
    _require_avatar_session(request, session_id)
    turn, replayed = await service.create_turn(
        session,
        context=context,
        session_id=session_id,
        upload_file=file,
        declared_sha256=sha256_value,
        idempotency_key=idempotency_key,
        client_duration_ms=client_duration_ms,
        client_version=client_version,
        settings=settings,
        storage=VoiceQaStorage(settings),
    )
    if replayed:
        response.status_code = status.HTTP_200_OK
    return ok(
        request,
        VoiceQaTurnMutationRead(
            turn=service.to_read(turn),
            idempotent_replay=replayed,
        ),
    )


@router.post(
    "/sessions/{session_id}/text-turns",
    response_model=SuccessResponse[VoiceQaTurnMutationRead],
    status_code=status.HTTP_201_CREATED,
    responses=COMMON_ERROR_RESPONSES,
)
async def create_voice_qa_text_turn(
    session_id: UUID,
    payload: VoiceQaTextQuestionCreate,
    request: Request,
    response: Response,
    header_idempotency_key: str = Depends(require_idempotency_key),
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
    settings: Settings = Depends(get_runtime_settings),
) -> SuccessResponse[VoiceQaTurnMutationRead]:
    claims = _avatar_claims(request)
    if claims is None:
        raise AppError(
            code="DIGITAL_AVATAR_TOKEN_REQUIRED",
            message="A digital avatar token is required.",
            status_code=401,
        )
    _require_avatar_session(request, session_id)
    if payload.idempotency_key != header_idempotency_key:
        raise AppError(
            code="IDEMPOTENCY_CONFLICT",
            message="The body and header idempotency keys do not match.",
            status_code=409,
        )
    turn, replayed = await service.create_text_turn(
        session,
        context=context,
        session_id=session_id,
        question=payload.question,
        idempotency_key=payload.idempotency_key,
        client_version=payload.client_version,
        authorization_profile_id=payload.authorization_profile_id,
        storage=VoiceQaStorage(settings),
    )
    if replayed:
        response.status_code = status.HTTP_200_OK
    return ok(
        request,
        VoiceQaTurnMutationRead(
            turn=service.to_read(turn),
            idempotent_replay=replayed,
        ),
    )


@router.get(
    "/turns/{turn_id}",
    response_model=SuccessResponse[VoiceQaTurnRead],
    responses=COMMON_ERROR_RESPONSES,
)
async def get_voice_qa_turn(
    turn_id: UUID,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
    settings: Settings = Depends(get_runtime_settings),
) -> SuccessResponse[VoiceQaTurnRead]:
    turn, _ = await service.get_turn(session, context=context, turn_id=turn_id)
    _require_avatar_session(request, turn.session_id)
    return ok(request, service.to_read(turn, storage=VoiceQaStorage(settings)))


@router.post(
    "/turns/{turn_id}/cancel",
    response_model=SuccessResponse[VoiceQaCancelRead],
    responses=COMMON_ERROR_RESPONSES,
)
async def cancel_voice_qa_turn(
    turn_id: UUID,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[VoiceQaCancelRead]:
    if _avatar_claims(request) is not None:
        existing, _ = await service.get_turn(session, context=context, turn_id=turn_id)
        _require_avatar_session(request, existing.session_id)
    turn, replayed = await service.cancel_turn(
        session, context=context, turn_id=turn_id
    )
    return ok(
        request,
        VoiceQaCancelRead(turn=service.to_read(turn), idempotent_replay=replayed),
    )


@router.post(
    "/turns/{turn_id}/retry",
    response_model=SuccessResponse[VoiceQaRetryRead],
    responses=COMMON_ERROR_RESPONSES,
)
async def retry_voice_qa_turn(
    turn_id: UUID,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[VoiceQaRetryRead]:
    if _avatar_claims(request) is not None:
        existing, _ = await service.get_turn(session, context=context, turn_id=turn_id)
        _require_avatar_session(request, existing.session_id)
    turn, resumed_from = await service.retry_turn(
        session, context=context, turn_id=turn_id
    )
    return ok(
        request,
        VoiceQaRetryRead(turn=service.to_read(turn), resumed_from=resumed_from),
    )


@router.get("/turns/{turn_id}/answer-audio", responses=COMMON_ERROR_RESPONSES)
async def get_voice_qa_answer_audio(
    turn_id: UUID,
    request: Request,
    range_header: str | None = Header(default=None, alias="Range"),
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
    settings: Settings = Depends(get_runtime_settings),
) -> Response:
    turn, _ = await service.get_turn(session, context=context, turn_id=turn_id)
    _require_avatar_session(request, turn.session_id)
    if turn.no_reliable_knowledge:
        raise AppError(
            code="VOICE_ANSWER_AUDIO_NOT_AVAILABLE",
            message="No answer audio is generated without reliable knowledge.",
            status_code=404,
        )
    if turn.answer_audio_ref is None or turn.answer_content_type is None:
        raise AppError(
            code="VOICE_ANSWER_AUDIO_NOT_READY",
            message="The answer audio is not ready.",
            status_code=409,
        )
    if turn.answer_content_type != "audio/wav":
        raise AppError(
            code="VOICE_ANSWER_AUDIO_FORMAT_INVALID",
            message="The answer audio content type is invalid.",
            status_code=409,
        )
    try:
        path = VoiceQaStorage(settings).open_for_read(turn.answer_audio_ref)
        content = path.read_bytes()
    except (AppError, OSError) as exc:
        raise AppError(
            code="VOICE_ANSWER_AUDIO_CACHE_EXPIRED",
            message="The cached answer audio is no longer available.",
            status_code=410,
        ) from exc
    validated = validate_answer_wav(content)
    if not turn.answer_audio_sha256 or not secrets.compare_digest(
        validated.sha256, turn.answer_audio_sha256
    ):
        raise AppError(
            code="VOICE_ANSWER_AUDIO_HASH_MISMATCH",
            message="The answer audio failed its download integrity check.",
            status_code=409,
        )
    size = len(content)
    start, end, response_status = 0, size - 1, 200
    headers = {
        "Accept-Ranges": "bytes",
        "Cache-Control": "private, no-store",
        "ETag": validated.sha256,
        "X-Content-SHA256": validated.sha256,
        "X-Content-Type-Options": "nosniff",
    }
    if range_header is not None:
        match = _RANGE.fullmatch(range_header.strip())
        if match is None:
            raise AppError(
                code="INVALID_RANGE",
                message="The requested audio byte range is invalid.",
                status_code=416,
            )
        left, right = match.groups()
        if left:
            start = int(left)
            end = min(int(right), size - 1) if right else size - 1
        elif right:
            length = min(int(right), size)
            start, end = size - length, size - 1
        if start < 0 or start > end or start >= size:
            raise AppError(
                code="INVALID_RANGE",
                message="The requested audio byte range is invalid.",
                status_code=416,
            )
        response_status = 206
        headers["Content-Range"] = f"bytes {start}-{end}/{size}"
    headers["Content-Length"] = str(end - start + 1)

    return Response(
        content=content[start : end + 1],
        status_code=response_status,
        media_type="audio/wav",
        headers=headers,
    )
