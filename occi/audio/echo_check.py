"""Acoustic echo detector comparing microphone and speaker loopback energy.

If the operator uses open speakers instead of headphones, the microphone picks
up the other person's voice, which degrades speaker labeling. This detector
tracks short-time energy envelopes of both streams and emits a warning when the
microphone consistently mirrors loopback speech for several seconds.
"""

from __future__ import annotations

import threading
from collections import deque

import numpy as np

from occi.events import EchoWarningEvent, Speaker

ECHO_WARNING_TEXT = "Use headphones for accurate speaker labels."


class EchoDetector:
    """Sliding-window energy tracker that detects speaker-to-mic acoustic echo."""

    def __init__(
        self,
        bin_seconds: float = 0.1,
        window_bins: int = 40,
        min_active_bins: int = 15,
        loopback_speech_threshold: float = 0.015,
        mic_echo_floor: float = 0.004,
        correlation_on_threshold: float = 0.65,
        correlation_off_threshold: float = 0.45,
        sustain_seconds: float = 3.0,
    ) -> None:
        self._bin_seconds = bin_seconds
        self._window_bins = window_bins
        self._min_active_bins = min_active_bins
        self._loopback_speech_threshold = loopback_speech_threshold
        self._mic_echo_floor = mic_echo_floor
        self._corr_on = correlation_on_threshold
        self._corr_off = correlation_off_threshold
        self._sustain_seconds = sustain_seconds

        self._lock = threading.Lock()
        self._mic_bins: dict[int, list[float]] = {}
        self._loop_bins: dict[int, list[float]] = {}
        self._aligned_bins: deque[tuple[int, float, float]] = deque(maxlen=window_bins)
        self._echo_started_s: float | None = None
        self._active = False

    def reset(self) -> None:
        """Clear accumulated history (called when capture stops or restarts)."""
        with self._lock:
            self._mic_bins.clear()
            self._loop_bins.clear()
            self._aligned_bins.clear()
            self._echo_started_s = None
            self._active = False

    def update(
        self,
        speaker: Speaker,
        timestamp_s: float,
        rms: float,
    ) -> EchoWarningEvent | None:
        """Record an energy sample and return an ``EchoWarningEvent`` if state changes."""
        bucket = int(timestamp_s / self._bin_seconds)
        with self._lock:
            if speaker == "you":
                self._mic_bins.setdefault(bucket, []).append(rms)
            else:
                self._loop_bins.setdefault(bucket, []).append(rms)

            # Flush buckets where both streams have reported, or clean stale old buckets.
            cutoff = bucket - self._window_bins
            for stale_map in (self._mic_bins, self._loop_bins):
                stale_keys = [k for k in stale_map if k < cutoff]
                for k in stale_keys:
                    del stale_map[k]

            ready = sorted(set(self._mic_bins) & set(self._loop_bins))
            if not ready:
                return None

            for b in ready:
                mic_val = float(np.mean(self._mic_bins.pop(b)))
                loop_val = float(np.mean(self._loop_bins.pop(b)))
                self._aligned_bins.append((b, mic_val, loop_val))

            return self._evaluate_locked(timestamp_s)

    def _evaluate_locked(self, now_s: float) -> EchoWarningEvent | None:
        """Evaluate correlation across aligned energy bins (caller holds ``self._lock``)."""
        if len(self._aligned_bins) < self._min_active_bins:
            return None

        mic = np.array([row[1] for row in self._aligned_bins], dtype=np.float32)
        loop = np.array([row[2] for row in self._aligned_bins], dtype=np.float32)

        active_mask = loop >= self._loopback_speech_threshold
        if int(np.sum(active_mask)) < self._min_active_bins:
            return None

        if float(np.mean(mic[active_mask])) < self._mic_echo_floor:
            similarity = 0.0
        else:
            similarity = self._max_lagged_correlation(mic, loop)

        if similarity >= self._corr_on:
            if self._echo_started_s is None:
                self._echo_started_s = now_s
            if (
                not self._active
                and (now_s - self._echo_started_s) >= self._sustain_seconds
            ):
                self._active = True
                return EchoWarningEvent(
                    active=True,
                    message=ECHO_WARNING_TEXT,
                    similarity=similarity,
                )
        elif similarity < self._corr_off:
            self._echo_started_s = None
            if self._active:
                self._active = False
                return EchoWarningEvent(
                    active=False,
                    message="",
                    similarity=similarity,
                )

        return None

    @staticmethod
    def _max_lagged_correlation(mic: np.ndarray, loop: np.ndarray) -> float:
        """Compute max Pearson correlation for lag 0 or +1 bin (100 ms acoustic delay)."""
        best = 0.0
        for lag in (0, 1):
            a = mic[lag:]
            b = loop[: loop.size - lag]
            if a.size < 8:
                continue
            a_std = float(np.std(a))
            b_std = float(np.std(b))
            if a_std < 1e-6 or b_std < 1e-6:
                continue
            corr = float(np.corrcoef(a, b)[0, 1])
            if np.isfinite(corr) and corr > best:
                best = corr
        return best
