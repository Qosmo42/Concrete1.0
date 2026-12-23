"""Picklable test helper worker backend for testing P3.1 / Item 12 spawned worker faults."""

from __future__ import annotations

import json
import os
import signal
import time
from pathlib import Path
from typing import Any

from occi.config import LlmConfig, LlmProfileConfig


class _TestWorkerBackend:
    """Fake LlmBackend used inside a spawned multiprocessing worker for worker-process tests."""

    def __init__(self, llm_config: LlmConfig, app_dir: Path) -> None:
        self._config = llm_config
        self._app_dir = app_dir
        self._loaded = False
        self._load_error: str | None = None

    @property
    def is_loaded(self) -> bool:
        return self._loaded

    @property
    def load_error(self) -> str | None:
        return self._load_error

    @property
    def active_profile(self) -> LlmProfileConfig:
        return self._config.get_active_profile()

    def resolve_model_path(self) -> Path:
        return self._app_dir / "fake-worker-model.gguf"

    def load(self) -> bool:
        self._loaded = True
        return True

    def unload(self) -> None:
        self._loaded = False

    def count_tokens(self, text: str) -> int:
        return max(1, len(text.split()))

    def generate_json_stream(
        self,
        messages: list[dict[str, str]],
        json_schema: dict[str, Any],  # noqa: ARG002
        on_token: Any = None,
        on_first_token: Any = None,
        cancel_event: Any = None,  # noqa: ARG002
    ) -> str:
        user_msg = messages[-1]["content"] if messages else ""
        if "KILL_ME_MID_GEN" in user_msg:
            if on_first_token:
                on_first_token()
            if on_token:
                on_token('{"should_suggest": true, "suggested_reply": "Let me')
            time.sleep(0.05)
            # Simulate native llama.cpp crash killing ONLY the child worker process.
            os.kill(os.getpid(), getattr(signal, "SIGKILL", signal.SIGTERM))
        if "HANG_FOREVER" in user_msg:
            # Simulate C-level prefill stall ignoring cancel_event so parent must force-kill.
            time.sleep(30.0)
        if on_first_token:
            on_first_token()
        if on_token:
            on_token('{"should_suggest": true, ')
        return json.dumps(
            {
                "should_suggest": True,
                "intent": "pricing_concern",
                "suggested_reply": "Let me check our current fee waiver eligibility for you.",
                "reason": "Direct answer",
                "strategy": "handle_objection",
                "confidence": "high",
                "card_ids_used": ["sales-price-001"],
                "needs_info": None,
                "topic": "Fee",
                "customer_need": None,
            }
        )

    def generate_summary(
        self,
        turns_text: str,
        previous_summary: str,  # noqa: ARG002
        cancel_event: Any = None,  # noqa: ARG002
    ) -> str | None:
        if "HANG_SUMMARY" in turns_text:
            time.sleep(30.0)
        return "Summary ok"


def make_fake_worker_backend(cfg: LlmConfig, app_dir: Path) -> _TestWorkerBackend:
    """Factory imported inside spawned worker process via custom_factory_path."""
    return _TestWorkerBackend(cfg, app_dir)
