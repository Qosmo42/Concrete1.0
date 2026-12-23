"""Thread-safe live transcript state with automatic sensitive-data redaction."""

from __future__ import annotations

import threading
from collections.abc import Callable
from dataclasses import replace

from occi.asr.two_pass import text_changed_materially
from occi.conversation.redact import redact_with_history
from occi.events import Speaker, Utterance


class TranscriptManager:
    """Maintains chronological final utterances plus active partial text per speaker.

    All incoming partial and final utterances are redacted before being retained
    or passed to downstream storage and context listeners.
    """

    def __init__(
        self,
        max_utterances: int = 2000,
        on_final_utterance: Callable[[Utterance], None] | None = None,
        on_utterance_updated: Callable[[Utterance], None] | None = None,
        redact_phone_numbers: bool = True,
    ) -> None:
        self._max_utterances = max_utterances
        self._on_final_utterance = on_final_utterance
        self._on_utterance_updated = on_utterance_updated
        self._redact_phone_numbers = redact_phone_numbers
        self._lock = threading.Lock()
        self._finals: list[Utterance] = []
        self._partials: dict[Speaker, Utterance | None] = {"you": None, "other": None}
        self._revision = 0

    @property
    def revision(self) -> int:
        """Monotonically increasing counter bumped on every transcript change."""
        with self._lock:
            return self._revision

    def set_on_final_callback(
        self,
        callback: Callable[[Utterance], None] | None,
    ) -> None:
        """Attach or replace the listener invoked for every redacted final utterance."""
        with self._lock:
            self._on_final_utterance = callback

    def clear(self) -> None:
        """Reset all stored utterances and active partials for a new session."""
        with self._lock:
            self._finals.clear()
            self._partials = {"you": None, "other": None}
            self._revision += 1

    def add_utterance(self, utterance: Utterance) -> Utterance:
        """Redact sensitive data (including cross-turn splits) and record utterance (D2)."""
        callback: Callable[[Utterance], None] | None = None
        update_cb = self._on_utterance_updated
        retroactive_updates: list[Utterance] = []
        should_notify = True
        with self._lock:
            history_norm = [u.normalized_text or u.text for u in self._finals]
            raw_updates, redacted_raw = redact_with_history(
                [u.text for u in self._finals],
                utterance.text,
                redact_phone_numbers=self._redact_phone_numbers,
            )
            norm_updates, redacted_norm = redact_with_history(
                history_norm,
                utterance.normalized_text,
                redact_phone_numbers=self._redact_phone_numbers,
            )
            safe_utt = replace(
                utterance,
                text=redacted_raw,
                normalized_text=redacted_norm,
            )
            if safe_utt.is_final:
                for idx in sorted(set(raw_updates) | set(norm_updates)):
                    if 0 <= idx < len(self._finals):
                        old_u = self._finals[idx]
                        new_raw = raw_updates.get(idx, old_u.text)
                        new_norm = norm_updates.get(idx, old_u.normalized_text)
                        updated_u = replace(
                            old_u,
                            text=new_raw,
                            normalized_text=new_norm,
                        )
                        self._finals[idx] = updated_u
                        retroactive_updates.append(updated_u)

                self._partials[safe_utt.speaker] = None
                replaced_idx: int | None = None
                if safe_utt.asr_pass == 2:
                    for idx in range(len(self._finals) - 1, -1, -1):
                        if self._finals[idx].id == safe_utt.id:
                            replaced_idx = idx
                            break
                if replaced_idx is not None:
                    prior = self._finals[replaced_idx]
                    self._finals[replaced_idx] = safe_utt
                    should_notify = text_changed_materially(
                        prior.normalized_text, safe_utt.normalized_text
                    )
                else:
                    self._finals.append(safe_utt)
                    if len(self._finals) > self._max_utterances:
                        del self._finals[: len(self._finals) - self._max_utterances]
                if should_notify:
                    callback = self._on_final_utterance
            else:
                self._partials[safe_utt.speaker] = safe_utt
            self._revision += 1

        if update_cb is not None:
            for prev_u in retroactive_updates:
                update_cb(prev_u)
        if callback is not None:
            callback(safe_utt)
        return safe_utt

    def snapshot(self) -> tuple[int, list[Utterance], dict[Speaker, Utterance | None]]:
        """Return ``(revision, final_utterances_copy, partials_copy)``."""
        with self._lock:
            return (
                self._revision,
                list(self._finals),
                dict(self._partials),
            )
