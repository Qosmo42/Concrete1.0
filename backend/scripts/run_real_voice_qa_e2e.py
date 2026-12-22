from __future__ import annotations

import argparse
import asyncio
import hashlib
import io
import json
import sys
import tempfile
import wave
from datetime import UTC, datetime
from pathlib import Path
from time import monotonic
from uuid import UUID, uuid4

import sqlalchemy as sa
from starlette.datastructures import Headers, UploadFile

from app.asr import AsrProvider, build_asr_provider
from app.core.config import Settings
from app.core.security import install_sensitive_log_filters, safe_error_message
from app.db.database import Database
from app.models.enums import Classification, ProviderPolicy, VoiceQaTurnStatus
from app.models.privacy import PrivacySettings
from app.models.voice_qa import VoiceQaSession, VoiceQaTurn
from app.schemas.voice_qa import VoiceQaSessionCreate
from app.services.knowledge_objects import KnowledgeObjectService
from app.services.model_gateway import ModelGateway, build_model_gateway
from app.services.voice_qa import VoiceQaService
from app.services.voice_qa_storage import VoiceQaStorage
from app.tts import TtsProvider, TtsRequest, build_tts_provider
from app.workers.embedding import EmbeddingWorker
from app.workers.voice_qa import VoiceQaWorker
from scripts.run_real_embedding_e2e import _cleanup, _seed

_TRANSCRIPT = "这是非敏感的语音问答验收证据。正式知识记录确认蓝鲸项目的测试代号是海棠七号。"
_KNOWLEDGE_TITLE = "蓝鲸项目非敏感验收"
_KNOWLEDGE_CONTENT = "正式知识确认蓝鲸项目的测试代号是海棠七号。"
_QUESTION = "蓝鲸项目的测试代号是什么？"


class _CountingAsrProvider(AsrProvider):
    def __init__(self, inner: AsrProvider) -> None:
        self.inner = inner
        self.provider = inner.provider
        self.submit_calls = 0

    async def prepare_audio_source(
        self,
        audio_file: str,
        *,
        source_url: str | None = None,
    ) -> str | None:
        return await self.inner.prepare_audio_source(audio_file, source_url=source_url)

    async def submit(
        self,
        audio_file: str,
        *,
        idempotency_key: str | None = None,
        source_url: str | None = None,
    ):
        self.submit_calls += 1
        return await self.inner.submit(
            audio_file,
            idempotency_key=idempotency_key,
            source_url=source_url,
        )

    async def get_status(self, provider_job_id: str):
        return await self.inner.get_status(provider_job_id)

    async def get_result(self, provider_job_id: str):
        return await self.inner.get_result(provider_job_id)


class _CountingModelGateway(ModelGateway):
    def __init__(self, inner: ModelGateway) -> None:
        self.inner = inner
        self.embedding_calls = 0
        self.answer_calls = 0

    async def embed(self, text: str, *, dimensions: int | None = None):
        self.embedding_calls += 1
        return await self.inner.embed(text, dimensions=dimensions)

    async def answer(self, *, question: str, contexts: list[str]):
        self.answer_calls += 1
        return await self.inner.answer(question=question, contexts=contexts)

    async def analyze_meeting(self, *, segments, prompt_version: str):
        return await self.inner.analyze_meeting(
            segments=segments,
            prompt_version=prompt_version,
        )


class _CountingTtsProvider(TtsProvider):
    def __init__(self, inner: TtsProvider) -> None:
        self.inner = inner
        self.provider = inner.provider
        self.synthesize_calls = 0

    async def synthesize(self, request: TtsRequest):
        self.synthesize_calls += 1
        return await self.inner.synthesize(request)


def _duration_ms(audio: bytes) -> int:
    with wave.open(io.BytesIO(audio), "rb") as stream:
        return round(stream.getnframes() * 1_000 / stream.getframerate())


def _elapsed_ms(start: datetime | None, end: datetime | None) -> int | None:
    if start is None or end is None:
        return None
    if start.tzinfo is None:
        start = start.replace(tzinfo=UTC)
    if end.tzinfo is None:
        end = end.replace(tzinfo=UTC)
    return max(0, round((end - start).total_seconds() * 1_000))


def _mimo_settings(base: Settings, state_root: Path) -> Settings:
    return base.model_copy(
        update={
            "audio_storage_root": state_root / "audio",
            "voice_qa_state_root": state_root / "voice-qa",
            "worker_id": f"d16-real-voice-{uuid4().hex[:8]}",
            "worker_lease_seconds": 300,
            "embedding_provider": "disabled",
            "embedding_model": None,
            "local_lexical_retrieval_enabled": True,
            "qa_lexical_min_similarity": 0.1,
            "vector_dimensions": 1536,
        }
    )


async def _remove_voice_rows(database: Database, vault_id: UUID) -> None:
    async with database.transaction() as session:
        session_ids = sa.select(VoiceQaSession.id).where(VoiceQaSession.vault_id == vault_id)
        await session.execute(sa.delete(VoiceQaTurn).where(VoiceQaTurn.session_id.in_(session_ids)))
        await session.execute(sa.delete(VoiceQaSession).where(VoiceQaSession.vault_id == vault_id))
        await session.execute(
            sa.delete(PrivacySettings).where(PrivacySettings.vault_id == vault_id)
        )


async def _run(report_path: Path | None, *, keep_data: bool) -> int:
    install_sensitive_log_filters()
    base = Settings()
    if not base.database_url.startswith("postgresql"):
        raise RuntimeError("The real MiMo voice test requires PostgreSQL")
    if {
        base.asr_provider,
        base.model_provider,
        base.tts_provider,
    } != {"xiaomi_mimo"}:
        raise RuntimeError("ASR, answer, and TTS must all use Xiaomi MiMo")
    if (
        base.effective_model_api_key is None
        or base.effective_tts_api_key is None
        or base.asr_api_key is None
    ):
        raise RuntimeError("A real Xiaomi MiMo credential is not configured")
    with tempfile.TemporaryDirectory(prefix="d16-real-voice-") as state_directory:
        settings = _mimo_settings(base, Path(state_directory))
        database = Database(settings.database_url, echo=False)
        context = None
        try:
            context, candidate_id = await _seed(
                database,
                transcript_text=_TRANSCRIPT,
                candidate_title=_KNOWLEDGE_TITLE,
                candidate_content=_KNOWLEDGE_CONTENT,
            )
            async with database.transaction() as session:
                session.add(
                    PrivacySettings(
                        vault_id=context.vault_id,
                        allow_third_party_asr=True,
                        allow_third_party_model=True,
                        allow_third_party_tts=True,
                        allow_save_voice_answers=True,
                    )
                )

            knowledge_service = KnowledgeObjectService()
            async with database.session() as session:
                knowledge_object, replayed = await knowledge_service.publish(
                    session,
                    context=context,
                    candidate_id=candidate_id,
                    idempotency_key=f"d16-real-voice-publish-{uuid4()}",
                    settings=settings,
                )
            if replayed:
                raise RuntimeError("The real voice knowledge publication replayed")

            real_gateway = build_model_gateway(settings)
            gateway = _CountingModelGateway(real_gateway)
            embedding_worker = EmbeddingWorker(
                database=database,
                gateway=gateway,
                settings=settings,
            )
            if not await embedding_worker.run_once():
                raise RuntimeError("The local lexical index task was not claimed")
            if gateway.embedding_calls != 0:
                raise RuntimeError("The lexical fallback unexpectedly called an embedding provider")

            real_tts = build_tts_provider(settings)
            question_audio_result = await real_tts.synthesize(
                TtsRequest(
                    text=_QUESTION,
                    model=settings.tts_model,
                    voice=settings.tts_voice,
                    speed=settings.tts_speed,
                    audio_format=settings.tts_format,
                    sample_rate=settings.tts_sample_rate,
                    request_id=f"d16-question-audio-{uuid4()}",
                )
            )
            question_audio = question_audio_result.audio
            question_audio_hash = hashlib.sha256(question_audio).hexdigest()
            question_duration_ms = _duration_ms(question_audio)

            voice_service = VoiceQaService()
            async with database.session() as session:
                voice_session = await voice_service.create_session(
                    session,
                    context=context,
                    payload=VoiceQaSessionCreate(
                        project_id=context.project_id,
                        meeting_id=knowledge_object.meeting_id,
                        classification_max=Classification.L1,
                        provider_policy=ProviderPolicy.ALLOW_APPROVED_THIRD_PARTY,
                    ),
                )

            idempotency_key = f"d16-real-voice-turn-{uuid4()}"

            def upload() -> UploadFile:
                return UploadFile(
                    io.BytesIO(question_audio),
                    filename="question.wav",
                    headers=Headers({"content-type": "audio/wav"}),
                )

            async with database.session() as session:
                turn, turn_replayed = await voice_service.create_turn(
                    session,
                    context=context,
                    session_id=voice_session.id,
                    upload_file=upload(),
                    declared_sha256=question_audio_hash,
                    idempotency_key=idempotency_key,
                    client_duration_ms=question_duration_ms,
                    client_version="d16-acceptance",
                    settings=settings,
                    storage=VoiceQaStorage(settings),
                )
            if turn_replayed:
                raise RuntimeError("The first real voice upload replayed")
            async with database.session() as session:
                repeated_turn, second_replayed = await voice_service.create_turn(
                    session,
                    context=context,
                    session_id=voice_session.id,
                    upload_file=upload(),
                    declared_sha256=question_audio_hash,
                    idempotency_key=idempotency_key,
                    client_duration_ms=question_duration_ms,
                    client_version="d16-acceptance",
                    settings=settings,
                    storage=VoiceQaStorage(settings),
                )
            if not second_replayed or repeated_turn.id != turn.id:
                raise RuntimeError("Voice upload idempotency did not replay the original turn")

            asr = build_asr_provider(settings)
            if asr is None:
                raise RuntimeError("The Xiaomi MiMo ASR provider is disabled")
            counted_asr = _CountingAsrProvider(asr)
            counted_tts = _CountingTtsProvider(real_tts)
            voice_worker = VoiceQaWorker(
                database=database,
                asr_provider=counted_asr,
                gateway=gateway,
                tts_provider=counted_tts,
                settings=settings,
            )
            worker_started_at = datetime.now(UTC)
            started = monotonic()
            if not await voice_worker.run_once():
                raise RuntimeError("The real voice task was not claimed")
            total_monotonic_ms = max(0, round((monotonic() - started) * 1_000))

            async with database.session() as session:
                stored_turn, _ = await voice_service.get_turn(
                    session,
                    context=context,
                    turn_id=turn.id,
                )
            if stored_turn.status != VoiceQaTurnStatus.SUCCEEDED:
                raise RuntimeError(
                    f"The real voice turn failed with safe code: {stored_turn.error_code}"
                )
            answer_path = VoiceQaStorage(settings).open_for_read(stored_turn.answer_audio_ref or "")
            answer_audio = answer_path.read_bytes()
            answer_audio_hash = hashlib.sha256(answer_audio).hexdigest()
            if answer_audio_hash != stored_turn.answer_audio_sha256:
                raise RuntimeError("The client playback audio hash did not match the response")
            _duration_ms(answer_audio)
            if not stored_turn.citation_refs:
                raise RuntimeError("The real voice answer did not retain a source citation")
            citation = stored_turn.citation_refs[0]
            if (
                citation.get("knowledge_object_id") != str(knowledge_object.id)
                or citation.get("candidate_id") != str(candidate_id)
                or not citation.get("segment_id")
            ):
                raise RuntimeError("The real voice citation locator is incomplete")
            if (
                counted_asr.submit_calls != 1
                or gateway.answer_calls != 1
                or counted_tts.synthesize_calls != 1
            ):
                raise RuntimeError("An idempotent replay repeated a paid provider stage")

            report = {
                "schema_version": 1,
                "executed_at": datetime.now(UTC).isoformat(),
                "data_classification": "non_sensitive_synthetic_acceptance_data",
                "plaintext_included": False,
                "credentials_included": False,
                "signed_urls_included": False,
                "session_id": str(voice_session.id),
                "turn_id": str(stored_turn.id),
                "question_audio_sha256": question_audio_hash,
                "asr": {
                    "provider": stored_turn.asr_provider,
                    "model": stored_turn.asr_model,
                    "request_id_masked": stored_turn.asr_request_id,
                    "submit_calls": counted_asr.submit_calls,
                },
                "retrieval": {
                    "mode": "lexical",
                    "hit_count": stored_turn.citation_count,
                    "embedding_provider_calls": gateway.embedding_calls,
                    "knowledge_object_ids": [
                        str(item["knowledge_object_id"]) for item in stored_turn.citation_refs
                    ],
                    "citation_locator_complete": True,
                },
                "answer": {
                    "model": settings.chat_model,
                    "mode": stored_turn.qa_mode,
                    "provider_calls": gateway.answer_calls,
                    "plaintext_included": False,
                },
                "tts": {
                    "provider": stored_turn.tts_provider,
                    "model": stored_turn.tts_model,
                    "request_id_masked": stored_turn.tts_request_id,
                    "provider_calls": counted_tts.synthesize_calls,
                },
                "answer_audio_sha256": answer_audio_hash,
                "client_boundaries": {
                    "recorded_wav_uploaded": True,
                    "idempotent_upload_replayed": True,
                    "playback_wav_validated": True,
                    "playback_hash_validated": True,
                },
                "latency_ms": {
                    "asr": _elapsed_ms(worker_started_at, stored_turn.asr_completed_at),
                    "retrieval_and_answer": _elapsed_ms(
                        stored_turn.asr_completed_at,
                        stored_turn.qa_completed_at,
                    ),
                    "tts_and_finalize": _elapsed_ms(
                        stored_turn.qa_completed_at,
                        stored_turn.completed_at,
                    ),
                    "total": total_monotonic_ms,
                },
                "final_status": stored_turn.status.value,
            }
            serialized = json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True)
            if report_path is not None:
                report_path.parent.mkdir(parents=True, exist_ok=True)
                report_path.write_text(  # noqa: ASYNC240 - one small final report
                    serialized + "\n",
                    encoding="utf-8",
                )
            print(json.dumps(report, ensure_ascii=False, sort_keys=True))
            return 0
        except Exception as exc:
            print(
                json.dumps(
                    {
                        "status": "failed",
                        "error": safe_error_message(str(exc)),
                        "plaintext_included": False,
                    },
                    ensure_ascii=False,
                    sort_keys=True,
                ),
                file=sys.stderr,
            )
            return 1
        finally:
            if context is not None and not keep_data:
                await _remove_voice_rows(database, context.vault_id)
                await _cleanup(database, context.vault_id)
            await database.dispose()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--report", type=Path)
    parser.add_argument("--keep-data", action="store_true")
    arguments = parser.parse_args()
    if sys.platform == "win32":
        with asyncio.Runner(loop_factory=asyncio.SelectorEventLoop) as runner:
            result = runner.run(_run(arguments.report, keep_data=arguments.keep_data))
    else:
        result = asyncio.run(_run(arguments.report, keep_data=arguments.keep_data))
    raise SystemExit(result)


if __name__ == "__main__":
    main()
