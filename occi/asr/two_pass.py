"""Two-pass offline ASR re-decoding, Whisper hallucination guards, and Hinglish hint monitor."""

from __future__ import annotations

import difflib
import logging
import re
import threading
import time
from collections import deque
from collections.abc import Callable
from dataclasses import replace

import numpy as np
import numpy.typing as npt

from occi.asr.engine import AsrResult, Hotword, OfflineAsrEngine
from occi.events import Speaker, Utterance
from occi.system.cpu_budget import CpuBudgetScheduler

_LOGGER = logging.getLogger("occi.asr.two_pass")
_PUNCT_SPACE_RE = re.compile(r"[^\w\u0900-\u097F\s]")


def _norm_compare(text: str) -> str:
    cleaned = _PUNCT_SPACE_RE.sub(" ", text.lower())
    return " ".join(cleaned.split())


def text_changed_materially(old_text: str, new_text: str) -> bool:
    """Return True when Pass-2 text differs materially from Pass-1 (not just punctuation)."""
    a = _norm_compare(old_text)
    b = _norm_compare(new_text)
    if a == b:
        return False
    if not a or not b:
        return True
    ratio = difflib.SequenceMatcher(None, a, b).ratio()
    return ratio < 0.85


def _has_excessive_repetition(text: str) -> bool:
    words = _norm_compare(text).split()
    if len(words) < 6:
        return False
    # Reject 3+ repeated bigrams or trigrams typical of Whisper loop hallucinations.
    for gram in (2, 3):
        seen: dict[tuple[str, ...], int] = {}
        for idx in range(len(words) - gram + 1):
            key = tuple(words[idx : idx + gram])
            seen[key] = seen.get(key, 0) + 1
            if seen[key] >= 3:
                return True
    return False


def should_accept_whisper_pass2(
    pcm16: npt.NDArray[np.int16],
    result: AsrResult,
    *,
    sample_rate: int = 16000,
    avg_logprob: float | None = None,
    compression_ratio: float | None = None,
) -> bool:
    """Guard against silent, low-logprob, high-compression, or looping Whisper outputs."""
    if pcm16.size < int(0.5 * max(1, sample_rate)):
        return False
    if not result.text or not result.text.strip():
        return False
    if avg_logprob is not None and avg_logprob < -1.2:
        return False
    if compression_ratio is not None and compression_ratio > 2.4:
        return False
    return not _has_excessive_repetition(result.text)


class SecondPassCoordinator:
    """Runs bounded background Pass-2 re-decoding without retaining audio on disk or RAM."""

    def __init__(
        self,
        offline_engine: OfflineAsrEngine,
        *,
        cpu_budget: CpuBudgetScheduler,
        postprocessor: object,
        sample_rate: int = 16000,
        is_whisper: bool = False,
    ) -> None:
        self._engine = offline_engine
        self._cpu_budget = cpu_budget
        self._postprocessor = postprocessor
        self._sample_rate = sample_rate
        self._is_whisper = is_whisper

        self._lock = threading.Lock()
        self.requests = 0
        self.completed = 0
        self.skipped = 0
        self.latencies_ms: deque[float] = deque(maxlen=200)
        self._active_threads: set[threading.Thread] = set()

    def submit_turn(
        self,
        pass1_utt: Utterance,
        turn_pcm16: npt.NDArray[np.int16],
        hotwords: list[Hotword],
        on_result: Callable[[Utterance], None],
    ) -> bool:
        """Schedule Pass-2 re-decoding if CPU budget grants a slot; always clears PCM."""
        with self._lock:
            self.requests += 1

        if turn_pcm16.size == 0 or not self._cpu_budget.request_second_pass_slot(
            timeout_s=0.0
        ):
            turn_pcm16.fill(0)
            with self._lock:
                self.skipped += 1
            return False

        t = threading.Thread(
            target=self._worker_run,
            args=(pass1_utt, turn_pcm16, list(hotwords), on_result),
            name=f"occi-asr-pass2-{pass1_utt.speaker}",
            daemon=True,
        )
        with self._lock:
            self._active_threads.add(t)
        t.start()
        return True

    def _worker_run(
        self,
        pass1_utt: Utterance,
        turn_pcm16: npt.NDArray[np.int16],
        hotwords: list[Hotword],
        on_result: Callable[[Utterance], None],
    ) -> None:
        t0 = time.perf_counter()
        try:
            res = self._engine.decode(turn_pcm16, hotwords=hotwords or None)
            meta = res.raw_metadata or {}
            avg_lp = meta.get("avg_logprob")
            comp_r = meta.get("compression_ratio")
            if self._is_whisper and not should_accept_whisper_pass2(
                turn_pcm16,
                res,
                sample_rate=self._sample_rate,
                avg_logprob=float(avg_lp) if avg_lp is not None else None,
                compression_ratio=float(comp_r) if comp_r is not None else None,
            ):
                return
            if not res.text or not res.text.strip():
                return

            norm_fn = getattr(self._postprocessor, "normalize", None)
            normalized = norm_fn(res.text) if callable(norm_fn) else res.text
            elapsed_ms = (time.perf_counter() - t0) * 1000.0
            updated = replace(
                pass1_utt,
                text=res.text,
                normalized_text=str(normalized),
                words=list(res.words) if res.words else pass1_utt.words,
                avg_confidence=(
                    res.avg_confidence
                    if res.avg_confidence is not None
                    else pass1_utt.avg_confidence
                ),
                asr_pass=2,
                asr_final_s=time.perf_counter(),
            )
            with self._lock:
                self.completed += 1
                self.latencies_ms.append(round(elapsed_ms, 2))
            on_result(updated)
        except Exception as exc:
            _LOGGER.warning("Pass-2 ASR decode failed softly: %s", exc)
        finally:
            # Wipe RAM turn audio buffer immediately on decode completion or failure.
            turn_pcm16.fill(0)
            self._cpu_budget.release_second_pass_slot()
            with self._lock:
                self._active_threads.discard(threading.current_thread())

    def wait_idle(self, timeout_s: float = 2.0) -> None:
        """Wait briefly for in-flight Pass-2 threads during clean stop or tests."""
        with self._lock:
            threads = list(self._active_threads)
        deadline = time.monotonic() + timeout_s
        for th in threads:
            rem = max(0.0, deadline - time.monotonic())
            th.join(timeout=rem)

    def stats(self) -> dict[str, object]:
        """Return non-PII Pass-2 runtime counters and P50/P95 latency."""
        with self._lock:
            lats = sorted(self.latencies_ms)
            reqs = self.requests
            comp = self.completed
            skip = self.skipped
        p95 = lats[int(round(0.95 * (len(lats) - 1)))] if lats else 0.0
        hit_rate = round(comp / float(reqs), 4) if reqs > 0 else 0.0
        return {
            "pass2_requests": reqs,
            "pass2_completed": comp,
            "pass2_skipped": skip,
            "pass2_hit_rate": hit_rate,
            "pass2_delay_p95_ms": round(float(p95), 2),
        }


class HinglishHintMonitor:
    """Monitors 60s window of English-mode turns for >30% low-conf / ``[unk]`` words."""

    def __init__(
        self,
        window_seconds: float = 60.0,
        low_conf_threshold: float = 0.45,
        ratio_threshold: float = 0.30,
        min_words: int = 8,
    ) -> None:
        self._window_s = float(window_seconds)
        self._low_conf = float(low_conf_threshold)
        self._ratio_threshold = float(ratio_threshold)
        self._min_words = int(min_words)
        self._events: deque[tuple[float, int, int]] = deque()
        self._conf_by_speaker: dict[Speaker, deque[float]] = {
            "you": deque(maxlen=50),
            "other": deque(maxlen=50),
        }

    def reset(self) -> None:
        """Clear sliding window state between sessions."""
        self._events.clear()
        for q in self._conf_by_speaker.values():
            q.clear()

    def _count_total_and_bad_words(self, utt: Utterance) -> tuple[int, int]:
        text_tokens = (utt.normalized_text or utt.text).split()
        if utt.words:
            bad = sum(
                1
                for word, _s, _e, conf in utt.words
                if "[unk]" in word.lower() or conf < self._low_conf
            )
            return len(utt.words), bad
        total_w = len(text_tokens)
        if utt.avg_confidence is not None and utt.avg_confidence < self._low_conf:
            return total_w, total_w
        bad = sum(1 for tok in text_tokens if "[unk]" in tok.lower())
        return total_w, bad

    def record_utterance(
        self,
        utt: Utterance,
        *,
        session_language: str,
        now_s: float | None = None,
    ) -> bool:
        """Record a final utterance and return True when English->Hinglish switch hint applies."""
        if not utt.is_final:
            return False
        if utt.avg_confidence is not None:
            self._conf_by_speaker[utt.speaker].append(utt.avg_confidence)

        if session_language != "english":
            return False

        total_w, bad_w = self._count_total_and_bad_words(utt)
        if total_w <= 0:
            return False

        ts = time.monotonic() if now_s is None else float(now_s)
        self._events.append((ts, total_w, bad_w))
        cutoff = ts - self._window_s
        while self._events and self._events[0][0] < cutoff:
            self._events.popleft()

        tot_win = sum(row[1] for row in self._events)
        bad_win = sum(row[2] for row in self._events)
        if tot_win < self._min_words:
            return False
        return (bad_win / float(tot_win)) > self._ratio_threshold

    def avg_confidence_by_stream(self) -> dict[Speaker, float | None]:
        """Return rolling average utterance confidence per speaker stream."""
        you_vals = list(self._conf_by_speaker["you"])
        other_vals = list(self._conf_by_speaker["other"])
        return {
            "you": round(sum(you_vals) / len(you_vals), 4) if you_vals else None,
            "other": (
                round(sum(other_vals) / len(other_vals), 4) if other_vals else None
            ),
        }
