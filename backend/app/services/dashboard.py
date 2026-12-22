from __future__ import annotations

from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import noload

from app.models.analysis import AnalysisCandidate, MeetingAnalysis
from app.models.audio import AudioFile
from app.models.enums import (
    AnalysisCandidateReviewStatus,
    CaptureState,
    KnowledgeIndexStatus,
    TaskStatus,
    TaskType,
)
from app.models.knowledge import KnowledgeObject
from app.models.meeting import Meeting
from app.models.processing import ProcessingTask
from app.schemas.dashboard import (
    DashboardAlert,
    DashboardMeeting,
    DashboardRead,
    DashboardTask,
)
from app.schemas.meeting import LatestTaskStatus
from app.services.access import AccessContext, sql_scope_predicates
from app.services.task import ProcessingTaskService


class DashboardService:
    async def get(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        recent_limit: int = 5,
    ) -> DashboardRead:
        scope = sql_scope_predicates(context, Meeting, exclude_l3=True)
        scoped_meetings = (
            sa.select(
                Meeting.id,
                Meeting.vault_id,
                Meeting.project_id,
                Meeting.started_at,
                Meeting.ended_at,
                Meeting.capture_state,
                Meeting.sync_state,
                Meeting.ingest_status,
                Meeting.classification,
            )
            .where(*scope)
            .subquery("dashboard_meetings")
        )

        meeting_stats = (
            await session.execute(
                sa.select(
                    sa.func.count(scoped_meetings.c.id),
                    sa.func.count(
                        sa.case(
                            (
                                scoped_meetings.c.capture_state
                                == CaptureState.RECORDING,
                                1,
                            )
                        )
                    ),
                )
            )
        ).one()
        meeting_count = int(meeting_stats[0] or 0)
        recording_count = int(meeting_stats[1] or 0)

        latest_tasks = (
            sa.select(
                ProcessingTask.id,
                ProcessingTask.meeting_id,
                ProcessingTask.task_type,
                ProcessingTask.status,
                ProcessingTask.progress,
                ProcessingTask.created_at,
                ProcessingTask.finished_at,
                ProcessingTask.error_code,
                sa.func.row_number()
                .over(
                    partition_by=ProcessingTask.meeting_id,
                    order_by=(
                        ProcessingTask.created_at.desc(),
                        ProcessingTask.id.desc(),
                    ),
                )
                .label("position"),
            )
            .where(ProcessingTask.vault_id == context.vault_id)
            .subquery("dashboard_latest_tasks")
        )
        processing_statuses = {
            TaskStatus.QUEUED,
            TaskStatus.SUBMITTING,
            TaskStatus.RUNNING,
            TaskStatus.RETRYING,
        }
        task_stats = (
            await session.execute(
                sa.select(
                    sa.func.count(
                        sa.case(
                            (latest_tasks.c.status.in_(processing_statuses), 1)
                        )
                    ),
                    sa.func.count(
                        sa.case((latest_tasks.c.status == TaskStatus.FAILED, 1))
                    ),
                )
                .select_from(scoped_meetings)
                .join(
                    latest_tasks,
                    sa.and_(
                        latest_tasks.c.meeting_id == scoped_meetings.c.id,
                        latest_tasks.c.position == 1,
                    ),
                    isouter=True,
                )
            )
        ).one()
        processing_count = int(task_stats[0] or 0)
        failed_count = int(task_stats[1] or 0)

        candidate_stats = (
            await session.execute(
                sa.select(
                    sa.func.count(
                        sa.case(
                            (
                                AnalysisCandidate.review_status
                                == AnalysisCandidateReviewStatus.NEEDS_REVIEW,
                                1,
                            )
                        )
                    ),
                    sa.func.count(
                        sa.case(
                            (
                                AnalysisCandidate.review_status
                                == AnalysisCandidateReviewStatus.APPROVED,
                                1,
                            )
                        )
                    ),
                )
                .select_from(AnalysisCandidate)
                .join(
                    MeetingAnalysis,
                    MeetingAnalysis.id == AnalysisCandidate.analysis_id,
                )
                .join(
                    scoped_meetings,
                    scoped_meetings.c.id == MeetingAnalysis.meeting_id,
                )
                .where(AnalysisCandidate.vault_id == context.vault_id)
            )
        ).one()
        pending_candidate_count = int(candidate_stats[0] or 0)
        approved_candidate_count = int(candidate_stats[1] or 0)

        knowledge_scope = sql_scope_predicates(
            context,
            KnowledgeObject,
            exclude_l3=True,
        )
        knowledge_stats = (
            await session.execute(
                sa.select(
                    sa.func.count(
                        sa.case((KnowledgeObject.is_active.is_(True), 1))
                    ),
                    sa.func.count(
                        sa.case(
                            (
                                sa.and_(
                                    KnowledgeObject.is_active.is_(True),
                                    KnowledgeObject.index_status.in_(
                                        {
                                            KnowledgeIndexStatus.PENDING,
                                            KnowledgeIndexStatus.QUEUED,
                                        }
                                    ),
                                ),
                                1,
                            )
                        )
                    ),
                    sa.func.count(
                        sa.case(
                            (
                                sa.and_(
                                    KnowledgeObject.is_active.is_(True),
                                    KnowledgeObject.index_status
                                    == KnowledgeIndexStatus.INDEXING,
                                ),
                                1,
                            )
                        )
                    ),
                    sa.func.count(
                        sa.case(
                            (
                                sa.and_(
                                    KnowledgeObject.is_active.is_(True),
                                    KnowledgeObject.index_status
                                    == KnowledgeIndexStatus.FAILED,
                                ),
                                1,
                            )
                        )
                    ),
                    sa.func.count(
                        sa.case((KnowledgeObject.is_active.is_(False), 1))
                    ),
                    sa.func.count(
                        sa.case(
                            (
                                KnowledgeObject.source_candidate_version
                                != AnalysisCandidate.row_version,
                                1,
                            )
                        )
                    ),
                )
                .select_from(KnowledgeObject)
                .join(
                    scoped_meetings,
                    scoped_meetings.c.id == KnowledgeObject.meeting_id,
                )
                .join(
                    AnalysisCandidate,
                    AnalysisCandidate.id == KnowledgeObject.source_candidate_id,
                )
                .where(
                    *knowledge_scope,
                    AnalysisCandidate.vault_id == context.vault_id,
                    AnalysisCandidate.analysis_id == KnowledgeObject.analysis_id,
                )
            )
        ).one()
        knowledge_count = int(knowledge_stats[0] or 0)
        waiting_index_count = int(knowledge_stats[1] or 0)
        indexing_count = int(knowledge_stats[2] or 0)
        index_failed_count = int(knowledge_stats[3] or 0)
        inactive_knowledge_count = int(knowledge_stats[4] or 0)
        mismatched_source_count = int(knowledge_stats[5] or 0)

        recent_meetings = await self._recent_meetings(
            session,
            scoped_meetings=scoped_meetings,
            latest_tasks=latest_tasks,
            context=context,
            limit=recent_limit,
        )
        recent_failed_tasks = await self._recent_tasks(
            session,
            scoped_meetings=scoped_meetings,
            status=TaskStatus.FAILED,
            vault_id=context.vault_id,
            limit=recent_limit,
        )
        recent_succeeded_tasks = await self._recent_tasks(
            session,
            scoped_meetings=scoped_meetings,
            status=TaskStatus.SUCCEEDED,
            vault_id=context.vault_id,
            limit=recent_limit,
        )

        failed_task_counts = dict(
            (
                await session.execute(
                    sa.select(ProcessingTask.task_type, sa.func.count())
                    .join(
                        scoped_meetings,
                        scoped_meetings.c.id == ProcessingTask.meeting_id,
                    )
                    .where(
                        ProcessingTask.vault_id == context.vault_id,
                        ProcessingTask.status == TaskStatus.FAILED,
                    )
                    .group_by(ProcessingTask.task_type)
                )
            ).all()
        )
        alerts = self._alerts(
            pending_candidates=pending_candidate_count,
            failed_indexes=index_failed_count,
            failed_transcriptions=int(
                failed_task_counts.get(TaskType.TRANSCRIBE, 0)
            ),
            failed_analyses=int(
                failed_task_counts.get(TaskType.COMPILE_MEETING, 0)
            ),
            processing_meetings=processing_count,
            inactive_knowledge=inactive_knowledge_count,
            mismatched_sources=mismatched_source_count,
        )
        transcription_failed = int(
            failed_task_counts.get(TaskType.TRANSCRIBE, 0)
        )
        analysis_failed = int(
            failed_task_counts.get(TaskType.COMPILE_MEETING, 0)
        )
        failed_tasks = sum(int(count) for count in failed_task_counts.values())
        reminders = [
            {
                "key": "reviews",
                "count": pending_candidate_count,
                "target": "/reviews",
            }
            if pending_candidate_count
            else None,
            {
                "key": "index_failed",
                "count": index_failed_count,
                "target": "/knowledge?index_status=failed",
            }
            if index_failed_count
            else None,
            {
                "key": "failed_tasks",
                "count": failed_tasks,
                "target": "/tasks?status=failed",
            }
            if failed_tasks
            else None,
        ]
        return DashboardRead(
            recording_status="recording" if recording_count else "idle",
            pending_reviews=pending_candidate_count,
            formal_knowledge_count=knowledge_count,
            pending_index=waiting_index_count + indexing_count,
            index_failed=index_failed_count,
            transcription_failed=transcription_failed,
            analysis_failed=analysis_failed,
            failed_tasks=failed_tasks,
            has_active_tasks=processing_count > 0,
            reminders=[item for item in reminders if item is not None],
            meeting_count=meeting_count,
            recent_meetings=recent_meetings,
            recording_meeting_count=recording_count,
            processing_meeting_count=processing_count,
            failed_meeting_count=failed_count,
            pending_candidate_count=pending_candidate_count,
            approved_candidate_count=approved_candidate_count,
            knowledge_object_count=knowledge_count,
            waiting_index_count=waiting_index_count,
            indexing_count=indexing_count,
            index_failed_count=index_failed_count,
            recent_failed_tasks=recent_failed_tasks,
            recent_succeeded_tasks=recent_succeeded_tasks,
            requires_user_action=bool(alerts),
            alerts=alerts,
        )

    async def _recent_meetings(
        self,
        session: AsyncSession,
        *,
        scoped_meetings: sa.Subquery,
        latest_tasks: sa.Subquery,
        context: AccessContext,
        limit: int,
    ) -> list[DashboardMeeting]:
        audio_counts = (
            sa.select(AudioFile.meeting_id, sa.func.count().label("count"))
            .where(AudioFile.vault_id == context.vault_id)
            .group_by(AudioFile.meeting_id)
            .subquery("dashboard_audio_counts")
        )
        pending_counts = (
            sa.select(MeetingAnalysis.meeting_id, sa.func.count().label("count"))
            .join(
                AnalysisCandidate,
                AnalysisCandidate.analysis_id == MeetingAnalysis.id,
            )
            .where(
                AnalysisCandidate.vault_id == context.vault_id,
                AnalysisCandidate.review_status
                == AnalysisCandidateReviewStatus.NEEDS_REVIEW,
            )
            .group_by(MeetingAnalysis.meeting_id)
            .subquery("dashboard_pending_counts")
        )
        knowledge_counts = (
            sa.select(KnowledgeObject.meeting_id, sa.func.count().label("count"))
            .where(
                *sql_scope_predicates(
                    context,
                    KnowledgeObject,
                    exclude_l3=True,
                ),
                KnowledgeObject.is_active.is_(True),
            )
            .group_by(KnowledgeObject.meeting_id)
            .subquery("dashboard_knowledge_counts")
        )
        rows = (
            await session.execute(
                sa.select(
                    scoped_meetings,
                    sa.func.coalesce(audio_counts.c.count, 0),
                    sa.func.coalesce(pending_counts.c.count, 0),
                    sa.func.coalesce(knowledge_counts.c.count, 0),
                    latest_tasks.c.id,
                    latest_tasks.c.task_type,
                    latest_tasks.c.status,
                    latest_tasks.c.progress,
                )
                .join(
                    audio_counts,
                    audio_counts.c.meeting_id == scoped_meetings.c.id,
                    isouter=True,
                )
                .join(
                    pending_counts,
                    pending_counts.c.meeting_id == scoped_meetings.c.id,
                    isouter=True,
                )
                .join(
                    knowledge_counts,
                    knowledge_counts.c.meeting_id == scoped_meetings.c.id,
                    isouter=True,
                )
                .join(
                    latest_tasks,
                    sa.and_(
                        latest_tasks.c.meeting_id == scoped_meetings.c.id,
                        latest_tasks.c.position == 1,
                    ),
                    isouter=True,
                )
                .order_by(
                    scoped_meetings.c.started_at.desc(),
                    scoped_meetings.c.id.desc(),
                )
                .limit(limit)
            )
        ).all()
        result: list[DashboardMeeting] = []
        for row in rows:
            latest_task = None
            if row[12] is not None:
                latest_task = LatestTaskStatus(
                    task_id=row[12],
                    task_type=row[13],
                    status=row[14],
                    progress=row[15],
                )
            result.append(
                DashboardMeeting(
                    id=row[0],
                    meeting_id=row[0],
                    started_at=row[3],
                    ended_at=row[4],
                    capture_state=row[5],
                    sync_state=row[6],
                    ingest_status=row[7],
                    classification=row[8],
                    audio_count=int(row[9]),
                    pending_review_count=int(row[10]),
                    knowledge_count=int(row[11]),
                    latest_task=latest_task,
                )
            )
        return result

    async def _recent_tasks(
        self,
        session: AsyncSession,
        *,
        scoped_meetings: sa.Subquery,
        status: TaskStatus,
        vault_id: UUID,
        limit: int,
    ) -> list[DashboardTask]:
        tasks = list(
            (
                await session.scalars(
                    sa.select(ProcessingTask)
                    .options(noload("*"))
                    .join(
                        scoped_meetings,
                        scoped_meetings.c.id == ProcessingTask.meeting_id,
                    )
                    .where(
                        ProcessingTask.vault_id == vault_id,
                        ProcessingTask.status == status,
                    )
                    .order_by(
                        ProcessingTask.updated_at.desc(),
                        ProcessingTask.id.desc(),
                    )
                    .limit(limit)
                )
            ).all()
        )
        return [
            DashboardTask(
                task_id=task.id,
                meeting_id=task.meeting_id,
                task_type=task.task_type,
                status=task.status,
                progress=task.progress,
                created_at=task.created_at,
                finished_at=task.finished_at,
                error_code=ProcessingTaskService.safe_error_code(task),
                error_summary=ProcessingTaskService.safe_error_summary(task),
            )
            for task in tasks
            if task.meeting_id is not None
        ]

    @staticmethod
    def _alerts(
        *,
        pending_candidates: int,
        failed_indexes: int,
        failed_transcriptions: int,
        failed_analyses: int,
        processing_meetings: int,
        inactive_knowledge: int,
        mismatched_sources: int,
    ) -> list[DashboardAlert]:
        definitions = (
            (
                "pending_candidates",
                pending_candidates,
                "warning",
                "/analysis-candidates",
                {"status": "needs_review"},
            ),
            (
                "failed_indexes",
                failed_indexes,
                "error",
                "/knowledge-objects",
                {"index_status": "failed"},
            ),
            (
                "failed_transcriptions",
                failed_transcriptions,
                "error",
                "/processing-tasks",
                {"task_type": "transcribe", "status": "failed"},
            ),
            (
                "failed_analyses",
                failed_analyses,
                "error",
                "/processing-tasks",
                {"task_type": "compile_meeting", "status": "failed"},
            ),
            (
                "processing_meetings",
                processing_meetings,
                "info",
                "/meetings",
                {"display_status": "processing"},
            ),
            (
                "inactive_knowledge",
                inactive_knowledge,
                "warning",
                "/knowledge-objects",
                {"is_active": False},
            ),
            (
                "mismatched_sources",
                mismatched_sources,
                "warning",
                "/knowledge-objects",
                {"source_version": "mismatched"},
            ),
        )
        return [
            DashboardAlert(
                type=alert_type,
                count=count,
                severity=severity,
                target_page=target_page,
                filters=filters,
            )
            for alert_type, count, severity, target_page, filters in definitions
            if count > 0
        ]
