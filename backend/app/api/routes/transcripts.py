from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_session, require_privileged_context
from app.core.responses import COMMON_ERROR_RESPONSES, SuccessResponse, ok
from app.schemas.transcription import TranscriptRead, TranscriptSegmentRead
from app.services.access import AccessContext
from app.services.transcription import TranscriptionService

router = APIRouter(prefix="/meetings", tags=["transcripts"])
service = TranscriptionService()


@router.get(
    "/{meeting_id}/transcript",
    response_model=SuccessResponse[TranscriptRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="查询会议真实 ASR 逐字稿",
)
async def get_meeting_transcript(
    meeting_id: UUID,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_privileged_context),
) -> SuccessResponse[TranscriptRead]:
    lookup = await service.get_transcript(
        session,
        context=context,
        meeting_id=meeting_id,
    )
    job = lookup.job
    transcript = lookup.transcript
    segments = (
        [
            TranscriptSegmentRead.from_segment(segment)
            for segment in sorted(
                transcript.segments,
                key=lambda item: item.sequence,
            )
        ]
        if transcript is not None
        else []
    )
    return ok(
        request,
        TranscriptRead(
            meeting_id=lookup.meeting.id,
            audio_id=job.audio_id if job is not None else None,
            job_id=job.id if job is not None else None,
            status=job.status if job is not None else None,
            full_text=transcript.full_text if transcript is not None else None,
            segments=segments,
            error_code=job.error_code if job is not None else None,
            error_message=job.error_message if job is not None else None,
        ),
    )
