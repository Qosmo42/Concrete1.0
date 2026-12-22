from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, Request, Response, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import (
    get_runtime_settings,
    get_session,
    require_idempotency_key,
    require_privileged_context,
)
from app.core.config import Settings
from app.core.responses import (
    COMMON_ERROR_RESPONSES,
    ErrorResponse,
    SuccessResponse,
    ok,
)
from app.schemas.audio import (
    AudioFileRead,
    AudioUploadRead,
    TranscriptionTaskRead,
)
from app.services.access import AccessContext
from app.services.audio import AudioUploadService

router = APIRouter(prefix="/meetings", tags=["audio-files"])
service = AudioUploadService()

_AUDIO_RESPONSES = {
    **COMMON_ERROR_RESPONSES,
    200: {
        "model": SuccessResponse[AudioUploadRead],
        "description": "Idempotent replay of the original upload",
    },
    413: {"model": ErrorResponse, "description": "Audio file exceeds 500 MiB"},
    415: {"model": ErrorResponse, "description": "Invalid WAV extension, type, or content"},
}


@router.post(
    "/{meeting_id}/audio",
    response_model=SuccessResponse[AudioUploadRead],
    status_code=status.HTTP_201_CREATED,
    responses=_AUDIO_RESPONSES,
    summary="上传会议 WAV 音频",
    description=(
        "接收 file 和 sha256 multipart 字段，从 Idempotency-Key 请求头读取幂等键，"
        "保存文件后原子创建 queued 转写任务。"
    ),
)
async def upload_meeting_audio(
    meeting_id: UUID,
    request: Request,
    response: Response,
    file: Annotated[UploadFile, File(description="WAV file content")],
    sha256_value: Annotated[
        str,
        Form(
            alias="sha256",
            min_length=64,
            max_length=64,
            pattern=r"^[0-9a-f]{64}$",
        ),
    ],
    idempotency_key: str = Depends(require_idempotency_key),
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_privileged_context),
    settings: Settings = Depends(get_runtime_settings),
) -> SuccessResponse[AudioUploadRead]:
    audio, task, replayed = await service.upload(
        session,
        context=context,
        meeting_id=meeting_id,
        upload_file=file,
        declared_sha256=sha256_value,
        idempotency_key=idempotency_key,
        storage_root=settings.audio_storage_root,
        temp_root=settings.audio_temp_root,
        max_upload_bytes=settings.audio_max_upload_bytes,
    )
    if replayed:
        response.status_code = status.HTTP_200_OK
    result = AudioUploadRead(
        audio=AudioFileRead.model_validate(audio),
        transcription_task=TranscriptionTaskRead.model_validate(task),
        idempotent_replay=replayed,
    )
    return ok(request, result)
