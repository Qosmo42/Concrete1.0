"""Unit tests for Phase 2.3 CPU budget scheduler, 512-frame ASR queues, and drop UI."""

from __future__ import annotations

import os
import queue
from pathlib import Path

import psutil

from occi.config import AudioConfig, load_config
from occi.events import AudioFrame
from occi.intelligence.llm_engine import resolve_thread_count
from occi.system.cpu_budget import CpuBudgetScheduler

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")


def test_resolve_thread_count_leaves_one_core_free_for_asr() -> None:
    """2.3: n_threads == max(1, physical_cores - 1) when configured_threads <= 0."""
    phys = psutil.cpu_count(logical=False)
    expected = max(1, int(phys) - 1) if phys and phys > 0 else 1
    assert resolve_thread_count(0) == expected
    assert resolve_thread_count(3) == 3


def test_cpu_budget_skips_second_pass_when_asr_backlog_exceeds_one_second() -> None:
    """2.3: Second pass is skipped cleanly when pass-1 backlog > 1.0 s."""
    sched = CpuBudgetScheduler(second_pass_backlog_limit_s=1.0)
    assert sched.update_asr_backlog("you", 10, chunk_duration_s=0.032) == 0.32
    assert sched.should_skip_second_pass() is False
    assert sched.request_second_pass_slot() is True
    sched.release_second_pass_slot()

    # 35 frames * 32 ms = 1.12 s > 1.0 s -> second pass skipped without blocking.
    assert sched.update_asr_backlog("other", 35, chunk_duration_s=0.032) > 1.0
    assert sched.should_skip_second_pass() is True
    assert sched.request_second_pass_slot() is False
    assert sched.stats()["second_pass_skipped_overload"] == 1


def test_audio_queues_are_512_and_overflow_shows_transcription_fell_behind(
    tmp_path: Path,
) -> None:
    """2.3: Raw/ASR queues hold 512 frames; capture drops surface 'Transcription fell behind'."""
    from PySide6.QtWidgets import QApplication

    from occi.audio.capture import DualAudioCaptureManager
    from occi.ui.audio_panel import AudioMonitorPanel

    you_q: queue.Queue[AudioFrame] = queue.Queue(maxsize=512)
    other_q: queue.Queue[AudioFrame] = queue.Queue(maxsize=512)
    mgr = DualAudioCaptureManager(AudioConfig(), you_q, other_q)
    assert mgr.you_worker._raw_queue.maxsize == 512
    assert mgr.other_worker._raw_queue.maxsize == 512
    assert mgr.dropped_audio_count() == 0

    mgr.you_worker.raw_queue_overflows = 2
    mgr.other_worker.frame_queue_overflows = 1
    assert mgr.dropped_audio_count() == 3

    app = QApplication.instance() or QApplication([])
    panel = AudioMonitorPanel(listening_allowed=True)
    panel.set_dropped_audio_count(mgr.dropped_audio_count())
    panel._flush_ui_updates()
    assert "Transcription fell behind" in panel._dropped_banner.text()
    panel.close()
    app.processEvents()

    # Verify config/main_window wiring uses 512-frame ASR queues.
    src = Path("occi/ui/main_window.py").read_text(encoding="utf-8")
    assert "queue.Queue(maxsize=512)" in src
    _ = load_config()
