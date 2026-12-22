from fastapi import APIRouter

from app.api.routes import (
    analysis,
    asr_audio,
    audio,
    authorization,
    backup,
    dashboard,
    digital_avatar,
    exports,
    jobs,
    knowledge,
    meetings,
    people,
    privacy,
    processing,
    relationships,
    results,
    transcripts,
    uploads,
    voice_qa,
)

api_router = APIRouter()
api_router.include_router(digital_avatar.router)
api_router.include_router(authorization.router)
api_router.include_router(backup.router)
api_router.include_router(dashboard.router)
api_router.include_router(exports.router)
api_router.include_router(meetings.router)
api_router.include_router(people.router)
api_router.include_router(privacy.router)
api_router.include_router(relationships.router)
api_router.include_router(audio.router)
api_router.include_router(analysis.router)
api_router.include_router(asr_audio.router)
api_router.include_router(jobs.router)
api_router.include_router(transcripts.router)
api_router.include_router(uploads.router)
api_router.include_router(processing.router)
api_router.include_router(results.router)
api_router.include_router(knowledge.router)
api_router.include_router(voice_qa.router)
