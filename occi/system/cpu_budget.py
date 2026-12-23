"""Cooperative CPU budget scheduler giving ASR pass-1 strict priority.

Coordinates heavy CPU users (the LLM worker and optional second-pass ASR)
against live pass-1 ASR queue backlog so transcription never starves on 2-core
CPUs. If pass-1 ASR backlog exceeds 1.0 second, second-pass ASR is skipped
immediately rather than queued.
"""

from __future__ import annotations

import threading
from typing import Any

from occi.events import Speaker


class CpuBudgetScheduler:
    """Tracks live ASR backlog and serializes optional heavy CPU slots."""

    def __init__(self, second_pass_backlog_limit_s: float = 1.0) -> None:
        self._limit_s = max(0.1, float(second_pass_backlog_limit_s))
        self._lock = threading.Lock()
        self._backlogs_s: dict[Speaker, float] = {"you": 0.0, "other": 0.0}
        self._heavy_sem = threading.Semaphore(1)
        self._second_pass_skipped_overload = 0
        self._llm_active = False

    def update_asr_backlog(
        self,
        speaker: Speaker,
        queued_frames: int,
        chunk_duration_s: float = 0.032,
    ) -> float:
        """Record current queue depth for ``speaker`` and return max backlog seconds."""
        backlog = max(0.0, int(queued_frames) * max(0.001, float(chunk_duration_s)))
        with self._lock:
            self._backlogs_s[speaker] = backlog
            return max(self._backlogs_s.values())

    def max_asr_backlog_s(self) -> float:
        """Return the highest active ASR queue backlog in seconds."""
        with self._lock:
            return max(self._backlogs_s.values())

    def should_skip_second_pass(self) -> bool:
        """Return True if live ASR pass-1 backlog exceeds the 1.0s safety budget."""
        return self.max_asr_backlog_s() > self._limit_s

    def request_second_pass_slot(self, timeout_s: float = 0.0) -> bool:
        """Try to claim the CPU slot for second-pass ASR; skip cleanly under load."""
        if self.should_skip_second_pass():
            with self._lock:
                self._second_pass_skipped_overload += 1
            return False
        acquired = (
            self._heavy_sem.acquire(blocking=True, timeout=timeout_s)
            if timeout_s > 0.0
            else self._heavy_sem.acquire(blocking=False)
        )
        if acquired and self.should_skip_second_pass():
            self._heavy_sem.release()
            with self._lock:
                self._second_pass_skipped_overload += 1
            return False
        return acquired

    def release_second_pass_slot(self) -> None:
        """Release the CPU slot previously acquired for second-pass ASR."""
        self._heavy_sem.release()

    def acquire_llm_slot(self, timeout_s: float | None = None) -> bool:
        """Claim the heavy CPU slot for LLM inference."""
        acquired = (
            self._heavy_sem.acquire(blocking=True)
            if timeout_s is None
            else self._heavy_sem.acquire(blocking=True, timeout=max(0.0, timeout_s))
        )
        if acquired:
            with self._lock:
                self._llm_active = True
        return acquired

    def release_llm_slot(self) -> None:
        """Release the heavy CPU slot held by LLM inference."""
        with self._lock:
            self._llm_active = False
        self._heavy_sem.release()

    def stats(self) -> dict[str, Any]:
        """Return non-PII CPU budget snapshot for status/telemetry."""
        with self._lock:
            return {
                "asr_backlog_s": round(max(self._backlogs_s.values()), 3),
                "second_pass_skipped_overload": self._second_pass_skipped_overload,
                "llm_active": self._llm_active,
            }
