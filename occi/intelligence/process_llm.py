"""Compatibility facade re-exporting ``LlmWorkerController`` as ``ProcessLlmEngine``."""

from __future__ import annotations

from occi.intelligence.llm_worker import (
    WORKER_CIRCUIT_OPEN_STATUS,
    WORKER_RESTARTING_STATUS,
    WORKER_STOPPED_STATUS,
    LlmWorkerController,
    WorkerCommand,
    WorkerCommandKind,
    WorkerRecoveryTracker,
    _worker_main,
)

ProcessLlmEngine = LlmWorkerController

__all__ = [
    "LlmWorkerController",
    "ProcessLlmEngine",
    "WORKER_CIRCUIT_OPEN_STATUS",
    "WORKER_RESTARTING_STATUS",
    "WORKER_STOPPED_STATUS",
    "WorkerCommand",
    "WorkerCommandKind",
    "WorkerRecoveryTracker",
    "_worker_main",
]
