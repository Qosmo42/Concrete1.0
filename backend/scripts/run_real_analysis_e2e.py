from __future__ import annotations

import argparse
import asyncio
import json
import logging
import sys
from datetime import UTC, datetime
from pathlib import Path
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.orm import selectinload

from app.core.config import Settings
from app.core.security import install_sensitive_log_filters, safe_error_message
from app.db.database import Database
from app.models.analysis import MeetingAnalysis
from app.models.enums import Classification, TaskStatus
from app.models.meeting import Meeting
from app.models.processing import ProcessingTask
from app.models.transcription import Transcript
from app.services.access import AccessContext, ActorRole
from app.services.analysis import MeetingAnalysisService
from app.services.model_gateway import build_model_gateway
from app.workers.analysis import MeetingAnalysisWorker


def _all_candidates(result: MeetingAnalysis) -> list[dict[str, object]]:
    return [*result.key_points, *result.decisions, *result.action_items]


async def _target_context(
    database: Database,
    meeting_id: UUID,
) -> AccessContext:
    async with database.session() as session:
        meeting = await session.get(Meeting, meeting_id)
        if meeting is None:
            raise RuntimeError("The requested smoke-test meeting does not exist")
        transcript = await session.scalar(
            sa.select(Transcript)
            .options(selectinload(Transcript.job))
            .where(
                Transcript.vault_id == meeting.vault_id,
                Transcript.meeting_id == meeting.id,
            )
            .order_by(Transcript.created_at.desc())
            .limit(1)
        )
        if transcript is None:
            raise RuntimeError("The requested meeting has no stored transcript")
        return AccessContext(
            vault_id=meeting.vault_id,
            actor_id=transcript.job.requested_by,
            actor_role=ActorRole.OWNER,
            project_id=meeting.project_id,
            classification_ceiling=Classification.L3,
            request_id=f"real-analysis-smoke-{meeting_id}",
        )


async def _load_result(
    database: Database,
    job_id: UUID,
) -> tuple[ProcessingTask, MeetingAnalysis | None, set[UUID]]:
    async with database.session() as session:
        task = await session.get(ProcessingTask, job_id)
        if task is None:
            raise RuntimeError("The meeting-analysis task disappeared")
        result = await session.scalar(
            sa.select(MeetingAnalysis).where(MeetingAnalysis.job_id == job_id)
        )
        transcript_id = task.task_metadata.get("transcript_id")
        transcript = await session.scalar(
            sa.select(Transcript)
            .options(selectinload(Transcript.segments))
            .where(Transcript.id == UUID(str(transcript_id)))
        )
        if transcript is None:
            raise RuntimeError("The task transcript disappeared")
        return task, result, {item.id for item in transcript.segments}


async def _run(meeting_id: UUID, report_path: Path) -> int:
    install_sensitive_log_filters()
    settings = Settings()
    if settings.model_provider not in {"dashscope", "xiaomi_mimo"}:
        raise RuntimeError("The real smoke test requires a supported model provider")
    if settings.effective_analysis_model is None:
        raise RuntimeError("ANALYSIS_MODEL or CHAT_MODEL is required")

    database = Database(
        settings.database_url,
        echo=False,
        pool_size=settings.database_pool_size,
        max_overflow=settings.database_max_overflow,
    )
    try:
        context = await _target_context(database, meeting_id)
        async with database.session() as session:
            task, _, replayed = await MeetingAnalysisService().create_job(
                session,
                context=context,
                meeting_id=meeting_id,
                settings=settings,
            )
        job_id = task.id
        if task.status == TaskStatus.QUEUED:
            async with database.transaction() as session:
                stored = await session.get(ProcessingTask, job_id)
                assert stored is not None
                stored.priority = 32_767
            worker = MeetingAnalysisWorker(
                database=database,
                gateway=build_model_gateway(settings),
                settings=settings.model_copy(
                    update={"worker_id": "real-analysis-smoke"}
                ),
            )
            if not await worker.run_once():
                raise RuntimeError("The analysis worker did not claim the smoke-test task")

        task, result, valid_segment_ids = await _load_result(database, job_id)
        candidates = _all_candidates(result) if result is not None else []
        cited_ids = {
            UUID(str(source_id))
            for candidate in candidates
            for source_id in candidate["source_segment_ids"]  # type: ignore[union-attr]
        }
        candidate_ids = [str(item["candidate_id"]) for item in candidates]
        report = {
            "schema_version": 1,
            "executed_at": datetime.now(UTC).isoformat(),
            "provider": settings.model_provider,
            "model": settings.effective_analysis_model,
            "prompt_version": settings.analysis_prompt_version,
            "idempotent_job_replay": replayed,
            "job": {
                "job_id": str(task.id),
                "status": task.status.value,
                "attempt_count": task.attempt_count,
                "max_attempts": task.max_attempts,
                "provider_status": task.provider_status,
                "provider_request_id_masked": task.provider_request_id,
                "provider_duration_ms": task.provider_duration_ms,
                "error_code": task.error_code,
                "error_message": (
                    safe_error_message(task.error_message)
                    if task.error_message
                    else None
                ),
            },
            "result": {
                "stored": result is not None,
                "review_status": result.review_status if result else None,
                "key_point_count": len(result.key_points) if result else 0,
                "decision_count": len(result.decisions) if result else 0,
                "action_item_count": len(result.action_items) if result else 0,
                "candidate_ids_unique": len(candidate_ids) == len(set(candidate_ids)),
                "all_sources_exist": cited_ids <= valid_segment_ids,
            },
            "transcript_included": False,
            "result_text_included": False,
            "secrets_included": False,
        }
        report_path.parent.mkdir(parents=True, exist_ok=True)
        report_path.write_text(  # noqa: ASYNC240 - one small local JSON report
            json.dumps(report, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        print(f"report={report_path.resolve()}")  # noqa: ASYNC240
        print(f"job_status={task.status.value}")  # noqa: ASYNC240
        print(f"analysis_job_id={task.id}")  # noqa: ASYNC240
        print(  # noqa: ASYNC240
            f"provider_request_id_masked={task.provider_request_id}"
        )
        return 0 if task.status == TaskStatus.SUCCEEDED else 1
    finally:
        await database.dispose()


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Run one billable, redacted, end-to-end model analysis test."
    )
    parser.add_argument("meeting_id", type=UUID)
    parser.add_argument(
        "--report",
        type=Path,
        default=Path("reports/real-analysis-smoke.json"),
    )
    args = parser.parse_args()
    if sys.platform == "win32":
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
    try:
        exit_code = asyncio.run(_run(args.meeting_id, args.report))
    except Exception as exc:
        logging.getLogger(__name__).error(
            "real model analysis smoke test failed error=%s",
            safe_error_message(exc),
        )
        raise SystemExit(1) from exc
    raise SystemExit(exit_code)


if __name__ == "__main__":
    main()
