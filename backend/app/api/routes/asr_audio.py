from __future__ import annotations

from pathlib import Path
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from fastapi.responses import FileResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_runtime_settings, get_session
from app.core.config import Settings
from app.core.errors import AppError
from app.models.audio import AudioFile
from app.services.signed_audio import verify_signed_audio_url

router = APIRouter(prefix="/asr/audio", tags=["asr"])


@router.get(
    "/{audio_id}",
    response_class=FileResponse,
    include_in_schema=False,
)
async def read_signed_asr_audio(
    audio_id: UUID,
    expires: int = Query(ge=0),
    signature: str = Query(min_length=64, max_length=64, pattern=r"^[0-9a-f]{64}$"),
    session: AsyncSession = Depends(get_session),
    settings: Settings = Depends(get_runtime_settings),
) -> FileResponse:
    if not verify_signed_audio_url(
        settings,
        audio_id=audio_id,
        expires=expires,
        signature=signature,
    ):
        raise AppError(
            code="SIGNED_AUDIO_URL_INVALID",
            message="音频访问地址无效或已过期",
            status_code=403,
        )
    audio = await session.get(AudioFile, audio_id)
    if audio is None:
        raise AppError(
            code="AUDIO_NOT_FOUND",
            message="音频不存在",
            status_code=404,
        )
    root = settings.audio_storage_root.resolve()
    path = (root / str(audio.meeting_id) / audio.stored_filename).resolve()
    if not path.is_relative_to(root) or not path.is_file():
        raise AppError(
            code="AUDIO_NOT_FOUND",
            message="音频不存在",
            status_code=404,
        )
    return FileResponse(
        path=Path(path),
        media_type="audio/wav",
        filename=None,
    )
