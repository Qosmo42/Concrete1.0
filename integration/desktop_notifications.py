"""Deduplicated, non-secret local KDE desktop notifications via installed `notify-send`.

Strictly bounded to meaningful owner-attention events:
  1. HUMAN_DECISION_NEEDED  — clarification or privileged approval required
  2. SERIOUS_FAILURE        — serious provider or execution failure / safe-stop
  3. BUDGET_EXHAUSTED       — project spending or dispatch ceiling reached
  4. COMPLETED_VERIFIED     — meaningful verified project completion
  5. GLOBAL_HOLD_ATTENTION  — durable Global Hold awaiting owner review/release

Security & UX invariants:
  - Uses ONLY existing installed `/usr/bin/notify-send` (zero new dependencies or cloud services).
  - NEVER includes credentials, tokens, prompts, file paths, code, or raw stack traces.
  - Deduplicates per `(project_id, category, dedupe_key)` within a configurable cooldown window.
  - Fails closed/silently in headless/offline environments or when disabled via
    `LUNA_SOL_DISABLE_DESKTOP_NOTIFICATIONS=1`.
"""

from __future__ import annotations

import os
import re
import shutil
import subprocess
import sys
import threading
import time
from typing import Any, Callable, Dict, Optional, Tuple
from integration.role_names import ARCHITECT
from backend.platform_support import LINUX, host_platform
from backend.platform_support import desktop as platform_desktop

ALLOWED_NOTIFICATION_CATEGORIES = frozenset({
    "HUMAN_DECISION_NEEDED",
    "SERIOUS_FAILURE",
    "BUDGET_EXHAUSTED",
    "COMPLETED_VERIFIED",
    "GLOBAL_HOLD_ATTENTION",
})

_SAFE_LABEL_RE = re.compile(r"[^A-Za-z0-9 _.-]+")

# Fixed, strictly non-secret templates per allowed category
_CATEGORY_TEMPLATES: Dict[str, Tuple[str, str, str]] = {
    "HUMAN_DECISION_NEEDED": (
        "normal",
        "Deciplain: Input needed",
        "Project '{project}' is waiting for your answer or approval. Open Deciplain to review.",
    ),
    "SERIOUS_FAILURE": (
        "critical",
        "Deciplain: Execution blocked",
        "Project '{project}' encountered a serious provider or execution failure and paused safely. Open Deciplain to inspect.",
    ),
    "BUDGET_EXHAUSTED": (
        "normal",
        "Deciplain: Budget ceiling reached",
        "Project '{project}' reached its authorized budget or dispatch limit and stopped safely. Open Deciplain to review.",
    ),
    "COMPLETED_VERIFIED": (
        "normal",
        "Deciplain: Project work completed",
        "Project '{project}' finished its verified tasks. Open Deciplain to review the results.",
    ),
    "GLOBAL_HOLD_ATTENTION": (
        "critical",
        "Deciplain: Project-wide hold active",
        "Project '{project}' is paused under a Global Hold awaiting your clarification or release. Open Deciplain to continue.",
    ),
}


def sanitize_notification_project_label(raw_label: str) -> str:
    """Strips paths, newlines, secrets, and punctuation to a safe <=40-char project identifier."""
    text = (raw_label or "project").strip()
    if "/" in text or "\\" in text:
        text = text.replace("\\", "/").rstrip("/").split("/")[-1] or "project"
    cleaned = _SAFE_LABEL_RE.sub(" ", text)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    if not cleaned:
        return "project"
    return cleaned[:40]


def _running_under_automated_tests() -> bool:
    """True when the process is an automated test run (unittest / pytest / tests/run_all.py)."""
    if os.environ.get("PYTEST_CURRENT_TEST"):
        return True
    if (os.environ.get("BENCHMARK_ISOLATED_TEST") or "").strip() == "1":
        return True
    main_mod = sys.modules.get("__main__")
    main_file = str(getattr(main_mod, "__file__", "") or "").replace("\\", "/")
    return (
        "/unittest/" in main_file
        or "/pytest/" in main_file
        or "/_pytest/" in main_file
        or main_file.endswith("/tests/run_all.py")
    )


class DesktopNotificationDispatcher:
    """Thread-safe, in-memory deduplicating dispatcher wrapping local `notify-send`."""

    def __init__(
        self,
        *,
        cooldown_seconds: float = 300.0,
        clock_fn: Optional[Callable[[], float]] = None,
        transport_fn: Optional[Callable[[str, str, str], bool]] = None,
    ) -> None:
        self.cooldown_seconds = max(1.0, float(cooldown_seconds))
        self._clock_fn = clock_fn or time.time
        self._transport_fn = transport_fn
        self._lock = threading.Lock()
        self._last_sent: Dict[Tuple[str, str, str], float] = {}

    def reset_dedupe_cache(self) -> None:
        with self._lock:
            self._last_sent.clear()

    def _is_enabled_env(self) -> bool:
        val = (os.environ.get("LUNA_SOL_DISABLE_DESKTOP_NOTIFICATIONS") or "").strip().lower()
        if val in ("1", "true", "yes", "on"):
            return False
        # Automated test runs must never reach the owner's real KDE desktop (observed 2026-12-07:
        # fixture projects p4g_1/p4g_2/p4g_3/proj_a raised real "Project-wide hold" notifications).
        return not _running_under_automated_tests()

    def _send_via_notify_send(self, urgency: str, title: str, body: str) -> bool:
        if host_platform() != LINUX:  # Windows toast, macOS notification centre; same fixed non-secret texts
            return platform_desktop.notify(title, body)
        if not (os.environ.get("DISPLAY") or os.environ.get("WAYLAND_DISPLAY") or os.environ.get("DBUS_SESSION_BUS_ADDRESS")):
            return False
        notify_bin = shutil.which("notify-send")
        if not notify_bin:
            return False
        try:
            proc = subprocess.run(
                [
                    notify_bin,
                    "--app-name=Deciplain",
                    f"--urgency={urgency}",
                    "--expire-time=8000",
                    title,
                    body,
                ],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                timeout=2.0,
                check=False,
            )
            return proc.returncode == 0
        except Exception:
            return False

    def notify(
        self,
        *,
        category: str,
        project_id: str,
        project_label: Optional[str] = None,
        dedupe_key: str = "default",
        detail_hint: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Sends a non-secret, deduplicated KDE desktop notification for an allowed category.

        Note: `detail_hint` is strictly ignored for free-form text and only maps known safe
        sub-states (e.g. 'clarification', 'approval', 'revised_plan_ready') so sensitive
        project data, prompts, credentials, or paths can NEVER leak into KDE notifications.
        """
        cat = (category or "").strip().upper()
        if cat not in ALLOWED_NOTIFICATION_CATEGORIES:
            return {"sent": False, "reason": "CATEGORY_NOT_ALLOWED", "category": cat}

        safe_project = sanitize_notification_project_label(project_label or project_id)
        safe_pid = sanitize_notification_project_label(project_id)
        safe_dedupe = sanitize_notification_project_label(dedupe_key or "default")
        now = float(self._clock_fn())

        cache_key = (safe_pid, cat, safe_dedupe)
        with self._lock:
            prev_ts = self._last_sent.get(cache_key)
            if prev_ts is not None and (now - prev_ts) < self.cooldown_seconds:
                return {
                    "sent": False,
                    "reason": "DEDUPLICATED_COOLDOWN",
                    "category": cat,
                    "project": safe_project,
                }

        urgency, title, body_tpl = _CATEGORY_TEMPLATES[cat]
        body = body_tpl.format(project=safe_project)
        hint = (detail_hint or "").strip().lower()
        if cat == "HUMAN_DECISION_NEEDED" and hint == "clarification":
            title = "Deciplain: Clarification needed"
            body = f"Project '{safe_project}' needs a quick answer to continue a task. Open Deciplain to reply."
        elif cat == "HUMAN_DECISION_NEEDED" and hint == "approval":
            title = "Deciplain: Owner approval needed"
            body = f"Project '{safe_project}' has a gated task awaiting your explicit approval. Open Deciplain to review."
        elif cat == "GLOBAL_HOLD_ATTENTION" and hint == "revised_plan_ready":
            title = "Deciplain: Revised plan ready"
            body = f"{ARCHITECT} prepared a revised plan for held project '{safe_project}'. Open Deciplain to review and decide."

        if not self._is_enabled_env() and self._transport_fn is None:
            return {
                "sent": False,
                "reason": "DISABLED_BY_ENV",
                "category": cat,
                "title": title,
                "body": body,
            }

        ok = (
            bool(self._transport_fn(urgency, title, body))
            if self._transport_fn is not None
            else self._send_via_notify_send(urgency, title, body)
        )
        if ok:
            with self._lock:
                self._last_sent[cache_key] = now
                if len(self._last_sent) > 256:
                    cutoff = now - self.cooldown_seconds
                    self._last_sent = {k: v for k, v in self._last_sent.items() if v >= cutoff}
            return {
                "sent": True,
                "reason": "DISPATCHED",
                "category": cat,
                "urgency": urgency,
                "title": title,
                "body": body,
            }
        return {
            "sent": False,
            "reason": "TRANSPORT_UNAVAILABLE",
            "category": cat,
            "urgency": urgency,
            "title": title,
            "body": body,
        }


_DEFAULT_DISPATCHER = DesktopNotificationDispatcher()


def send_kde_desktop_notification(
    *,
    category: str,
    project_id: str,
    project_label: Optional[str] = None,
    dedupe_key: str = "default",
    detail_hint: Optional[str] = None,
) -> Dict[str, Any]:
    """Module-level convenience wrapper using the shared deduplicating dispatcher."""
    return _DEFAULT_DISPATCHER.notify(
        category=category,
        project_id=project_id,
        project_label=project_label,
        dedupe_key=dedupe_key,
        detail_hint=detail_hint,
    )

