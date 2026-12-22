"""Real-time ReliabilityGate implementing Section 16 of the CareGesture report.

Rules:
  A. Confidence threshold rejection
  B. Stability window (consecutive frames AND configurable ~1.0s duration)
  C. Pending-request duplicate suppression (same type blocked; different types allowed)
  D. Cooldown period between repeated requests of same gesture
  E. Release rule (Neutral or No-Hand required before same gesture repeats)
  F. Missing hand resets stability buffer, satisfies release, never classifies as Neutral
"""

import time
from collections import deque
from typing import Deque, Dict, Optional, Set, Tuple


class ReliabilityGate:
    """Filters raw frame predictions into safe, non-duplicate caregiver requests."""

    def __init__(
        self,
        confidence_threshold: float = 0.72,
        stability_frames: int = 8,
        stability_window_sec: float = 1.0,
        cooldown_seconds: float = 8.0,
        require_release: bool = True,
        suppress_duplicate_pending: bool = True,
    ) -> None:
        self.confidence_threshold = confidence_threshold
        self.stability_frames = stability_frames
        self.stability_window_sec = stability_window_sec
        self.cooldown_seconds = cooldown_seconds
        self.require_release = require_release
        self.suppress_duplicate_pending = suppress_duplicate_pending

        self._buffer: Deque[str] = deque(maxlen=stability_frames)
        self._active_candidate: Optional[str] = None
        self._hold_started_at: Optional[float] = None
        self._last_trigger: Dict[str, float] = {}
        self._needs_release: Set[str] = set()

    def _reset_hold(self) -> None:
        self._buffer.clear()
        self._active_candidate = None
        self._hold_started_at = None

    def handle_no_hand(self) -> Tuple[Optional[str], str, int]:
        """Must be called whenever MediaPipe detects zero hands."""
        self._reset_hold()
        self._needs_release.clear()
        return None, "no_hand", 0

    def process(
        self,
        predicted_label: Optional[str],
        confidence: float,
        pending_types: Optional[Set[str]] = None,
        now: Optional[float] = None,
    ) -> Tuple[Optional[str], str, int]:
        """Process one frame prediction.

        Returns:
            (triggered_label_or_None, status_code, stable_frame_count)
        """
        t_now = time.monotonic() if now is None else now
        pending = pending_types or set()

        # Rule A: Confidence threshold rejection
        if not predicted_label or confidence < self.confidence_threshold:
            self._reset_hold()
            return None, "uncertain_rejected", 0

        # Neutral is a visible hand (distinct from no_hand) and satisfies Release rule
        if predicted_label == "neutral":
            self._reset_hold()
            self._needs_release.clear()
            return None, "neutral_released", 0

        if self._active_candidate != predicted_label:
            self._active_candidate = predicted_label
            self._hold_started_at = t_now
            self._buffer.clear()
            self._buffer.append(predicted_label)
        else:
            self._buffer.append(predicted_label)

        matches = sum(1 for item in self._buffer if item == predicted_label)
        elapsed_hold = t_now - (self._hold_started_at if self._hold_started_at is not None else t_now)

        # Rule E: Release rule
        if self.require_release and predicted_label in self._needs_release:
            return None, "awaiting_release", matches

        # Rule C: Duplicate suppression while same gesture is PENDING
        if self.suppress_duplicate_pending and predicted_label in pending:
            return None, "duplicate_pending", matches

        # Rule D: Cooldown
        last_time = self._last_trigger.get(predicted_label, -1e9)
        if t_now - last_time < self.cooldown_seconds:
            return None, "cooldown_active", matches

        # Rule B: Stability window (frames AND elapsed time)
        if matches >= self.stability_frames and elapsed_hold >= self.stability_window_sec:
            self._last_trigger[predicted_label] = t_now
            self._needs_release.add(predicted_label)
            self._reset_hold()
            return predicted_label, "triggered", matches

        return None, "stabilizing", matches
