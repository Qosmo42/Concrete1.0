from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest

from app.core.errors import ConflictError
from app.models.enums import TaskStatus, TaskType
from app.models.processing import ProcessingTask
from app.services.transcription_state import TranscriptionStateMachine


def _task(status: TaskStatus) -> ProcessingTask:
    return ProcessingTask(
        task_type=TaskType.TRANSCRIBE,
        status=status,
    )


@pytest.mark.parametrize(
    ("current", "target"),
    [
        (TaskStatus.QUEUED, TaskStatus.SUCCEEDED),
        (TaskStatus.SUCCEEDED, TaskStatus.RUNNING),
        (TaskStatus.CANCELLED, TaskStatus.QUEUED),
    ],
)
def test_illegal_transcription_state_transitions_are_rejected(
    current: TaskStatus,
    target: TaskStatus,
) -> None:
    task = _task(current)
    with pytest.raises(ConflictError) as raised:
        TranscriptionStateMachine._transition(
            task,
            target,
            now=datetime.now(UTC),
        )
    assert raised.value.code == "JOB_STATE_CONFLICT"
    assert task.status == current


def test_submission_call_requires_the_current_worker_lease() -> None:
    now = datetime.now(UTC)
    task = _task(TaskStatus.SUBMITTING)
    task.lease_owner = "worker-a"
    task.lease_expires_at = now + timedelta(seconds=60)
    machine = TranscriptionStateMachine()

    with pytest.raises(ConflictError) as raised:
        machine.mark_submission_call_started(
            task,
            worker_id="worker-b",
            lease_seconds=60,
            now=now,
        )
    assert raised.value.code == "JOB_STATE_CONFLICT"
    assert task.provider_status is None

    machine.mark_submission_call_started(
        task,
        worker_id="worker-a",
        lease_seconds=60,
        now=now,
    )
    assert task.status == TaskStatus.SUBMITTING
    assert task.provider_status == "submitting"
    assert task.lease_expires_at == now + timedelta(seconds=60)
