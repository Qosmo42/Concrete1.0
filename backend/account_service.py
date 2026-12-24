"""Connected Accounts: the owner's executor accounts (Codex, Claude Code, Antigravity), separate from any project's
permissions. Every action here is owner-initiated; nothing switches accounts on its own.

What this service does, and the only things it runs:
  * zero-inference status checks inside the same sandbox real runs use (`codex login status`, `claude auth status`,
    `agy login --status`, and for Antigravity `agy models` / `agy usage --json`);
  * the CLI's official sign-in command, pointed at a private profile folder: for Antigravity normally its browser sign-in,
    with no window, the page opened in the owner's own browser (integration/sign_in_runner.py, BrowserBridge); otherwise,
    and for Antigravity as a fallback, its link-and-code sign-in in a terminal window on the owner's desktop.
    A watcher (SignInWatchers) notices when that command ends and then runs the status checks above by itself; only
    those checks can make an account "signed in", never the window's own result;
  * the CLI's official sign-out command for a profile being disconnected.
It never reads, copies or returns the token files the CLIs keep in their profile folders, and it refuses an account
change while any project has background work or an outside run in progress. The check and the change happen under one
exclusive lease (AccountStore.change_lease), so work cannot start in between.
"""

from __future__ import annotations

import json
import logging
import re
import shutil
import sqlite3
import subprocess
import threading
import time
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

from integration.executor_accounts import (
    ACCOUNT_KINDS,
    DISPLAY_NAMES,
    AccountChangeRefused,
    AccountStore,
    ActiveAccount,
    HeldLock,
    SIGN_IN_METHODS,
    SIGN_IN_PROVIDERS as PROVIDER,
    SIGN_IN_TIMEOUT_SECONDS,
    display_command,
    official_sign_in_argv,
    official_sign_out_argv,
    scrub_emails,
    sign_in_runner_argv,
    terminal_argv,
    try_flock,
    utc_now_iso,
)
from backend.platform_support import LINUX, MACOS, PlatformFeatureUnavailable, host_platform
from backend.platform_support.desktop import terminal_popen_kwargs, terminal_returns_at_once
from backend.platform_support.processes import detached_popen_kwargs

LOG = logging.getLogger(__name__)

PROFILE_ID_RE = re.compile(r"^(codex|claude_code|antigravity):(computer|deciplain|acc_[0-9a-f]{12})$")
# What each CLI can report without a model request (found in each CLI's own help; nothing is guessed).
CAPABILITIES = {
    "codex": {"identity": False, "models": False, "quota": False,
              "note": "Codex reports whether it is signed in with ChatGPT, but not the account email, models or remaining quota."},
    "claude_code": {"identity": True, "models": False, "quota": False,
                    "note": "Claude Code reports the account and plan, but not its models or remaining quota."},
    "antigravity": {"identity": True, "models": True, "quota": True,
                    "note": "Antigravity reports the account, its models and remaining quota."},
}
ACTIVE_RUN_STATUSES = ("QUEUED", "RUNNING")


SIGN_IN_PHASES_OPEN = ("SIGNING_IN", "VERIFYING", "RETRYING", "READING_DETAILS")
# A saved sign-in that cannot be confirmed because the provider is out of reach is checked again by itself for this long.
RETRY_CHECK_SECONDS = 600.0
RETRY_WAITS = (2.0, 4.0, 8.0, 15.0, 30.0)
WINDOW_START_SECONDS = 20.0  # a window that has not started its command by then never will
SIGN_IN_STEPS = {
    "codex": "Open the link shown in the sign-in window, sign in to ChatGPT and enter the one-time code. It lasts 15 minutes.",
    "claude_code": "Your browser opens Claude's sign-in page. If it shows a code, paste it into the sign-in window.",
    "antigravity": "Open the link shown in the sign-in window, sign in with Google, then paste the code you get back into that window. "
                   "A message there about a keyring is expected: this account keeps its sign-in in its own private folder instead.",
}
BROWSER_SIGN_IN_STEPS = {
    "antigravity": "Google's sign-in page has opened in your browser. Choose the Google account for this profile and allow access. "
                   "Deciplain notices by itself when you are done; there is nothing to copy.",
    "codex": "OpenAI's sign-in page has opened in your browser. Sign in to ChatGPT with the account for this profile and allow access. "
             "Deciplain notices by itself when you are done; there is nothing to copy.",
    "claude_code": "Claude's sign-in page has opened in your browser. Sign in with the Claude account for this profile and authorize "
                   "Claude Code. Deciplain notices by itself when you are done; there is nothing to copy. If the page shows a code "
                   "instead, choose Use a code instead.",
}


def sign_in_outcome_message(kind: str, outcome: Optional[str], *, signed_in: bool, method: str = "code") -> Optional[str]:
    """What the owner should know and do, in plain words. Fixed texts: nothing from the sign-in window is quoted."""
    name, who = DISPLAY_NAMES[kind], PROVIDER[kind]
    browser = {
        "BROWSER_FAILED": "Deciplain could not open the sign-in page in your browser, so the sign-in did not start. Choose Sign in "
                          "to try again, or Sign in with a code.",
        "BROWSER_UNAVAILABLE": f"{name} asked for a code instead of using your browser. Choose Sign in with a code.",
        "PORT_BUSY": f"Another {name} sign-in is already waiting on this computer, in Deciplain, a terminal or another app. Deciplain "
                     "did not start a second one, because that would cancel it. Finish or close the other sign-in, then choose Sign in, "
                     "or choose Sign in with a code.",
        "TAKEN_OVER": f"Another {name} sign-in was started on this computer and took over, so this one stopped. Nothing was saved. "
                      "Choose Sign in when the other sign-in has finished, or Sign in with a code.",
        "DENIED": f"{who}'s page reported that access was not given: it was declined there, or this account may not use {name}. "
                  "Nothing was saved. Choose Sign in to try again.",
        "TIMED_OUT": "The sign-in page was not finished in time, so the sign-in was stopped. Choose Sign in to start again.",
        "WINDOW_CLOSED": "The sign-in was stopped before it finished. Choose Sign in to try again.",
        "NOT_STARTED": "The sign-in did not start. Choose Sign in to try again, or Sign in with a code.",
        "NOT_CONFIRMED": f"The browser sign-in finished, but {name} does not report this account as signed in. Choose Sign in to try again.",
        "CHECK_FAILED": "The browser sign-in finished, but Deciplain could not check the account. Choose Check sign-in to try the check again.",
    } if method == "browser" else {}
    text = browser.get(str(outcome or "")) or {
        "DNS": f"Your computer could not look up {who}'s address (a DNS problem), so no sign-in was saved. This is your internet "
               "connection, not your account. Checking again cannot fix it: when the connection is steady, choose Sign in.",
        "NETWORK": f"The connection to {who} failed, so no sign-in was saved. This is your internet connection, not your account. "
                   "Checking again cannot fix it: when the connection is steady, choose Sign in.",
        "CODE_REJECTED": f"{who} did not accept the code. It may be expired, already used or incomplete. Choose Sign in to get a new one.",
        "DENIED": f"{who} refused this sign-in. Check that this account may use {name}, then choose Sign in to try again.",
        "TIMED_OUT": "The sign-in was not finished in time, so its window was closed. Choose Sign in to start again.",
        "CANCELLED": "The sign-in was cancelled. Choose Sign in when you want to try again.",
        "WINDOW_CLOSED": "The sign-in window was closed before the sign-in finished. Choose Sign in to try again.",
        "BUSY": "The sign-in did not start, because this account was in use by running work or another sign-in window. "
                "Try again when that has finished.",
        "NOT_STARTED": "The sign-in window did not start. Choose Sign in to try again, or run the command below yourself and then "
                       "choose Check sign-in.",
        "FAILED": f"{name} ended the sign-in without finishing it and gave no reason Deciplain recognises. Choose Sign in to try again.",
        "NOT_CONFIRMED": f"The sign-in window finished, but {name} does not report this account as signed in. Choose Sign in to try again.",
        "CHECK_FAILED": "The sign-in window finished, but Deciplain could not check the account. Choose Check sign-in to try the check again.",
    }.get(str(outcome or ""))
    if text and signed_in:
        text += " The sign-in this account had before still works."
    return text


class SignInWatchers:
    """One background thread per open sign-in: waits for the window's command to end, then checks the account. What it
    finds is saved with the profile, so a page reload or an app restart loses nothing (see AccountService.resume_sign_ins)."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._threads: Dict[str, threading.Thread] = {}

    def running(self, key: str) -> bool:
        with self._lock:
            t = self._threads.get(key)
            return bool(t and t.is_alive())

    def start(self, key: str, target: Callable[[], None]) -> bool:
        with self._lock:
            t = self._threads.get(key)
            if t and t.is_alive():
                return False
            self._threads = {k: v for k, v in self._threads.items() if v.is_alive()}
            t = threading.Thread(target=target, name="account-sign-in", daemon=True)
            self._threads[key] = t
            t.start()
            return True

    def wait(self, timeout: float = 30.0) -> None:
        """For tests and a clean shutdown."""
        end = time.monotonic() + timeout
        with self._lock:
            threads = list(self._threads.values())
        for t in threads:
            t.join(max(0.0, end - time.monotonic()))


SIGN_IN_WATCHERS = SignInWatchers()


class _ProbeOnlyStore:
    """The controller needs only a folder for its per-check scratch homes; account checks touch no project data."""

    def __init__(self, state_root: Path) -> None:
        self.db_path = Path(state_root) / "account_checks" / "none.db"


def _default_terminal_launcher(argv: List[str]) -> int:
    """Opens the terminal on the owner's desktop. A window that closes at once (no display, no terminal) is an error,
    so the screen never claims a sign-in window opened when it did not. On macOS the command that opens Terminal ends
    at once by design; there only a failure to open it is an error."""
    proc = subprocess.Popen(argv, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                            **terminal_popen_kwargs(), close_fds=True)
    try:
        rc = proc.wait(timeout=1.5)
    except subprocess.TimeoutExpired:
        return int(proc.pid)  # still open: the owner is signing in
    if rc == 0 and terminal_returns_at_once():
        return int(proc.pid)
    raise RuntimeError(f"terminal exited at once (code {rc})")


def sign_in_sandboxed(kind: str) -> bool:
    """True where `kind`'s own sign-in runs in the coding-agent sandbox (macOS, Claude Code): see
    integration/external_agent_controller.py, SANDBOXED_SIGN_IN_KINDS. Typed in Terminal instead, that sign-in would go
    to the login Keychain, which Deciplain's checks and runs never reach."""
    from integration.external_agent_controller import SANDBOXED_SIGN_IN_KINDS

    return host_platform() == MACOS and kind in SANDBOXED_SIGN_IN_KINDS["macos"]


def agents_refused_here() -> Optional[str]:
    """Why no coding agent can run on this system at all (Windows: backend.platform_support.sandbox.AGENTS_UNSUPPORTED),
    else None. A sign-in there could never be checked, because the check runs in the agent sandbox too."""
    from backend.platform_support.sandbox import AGENTS_UNSUPPORTED

    return AGENTS_UNSUPPORTED.get(host_platform())


def sign_in_methods(kind: str) -> Tuple[str, ...]:
    """The sign-ins Deciplain offers for `kind` here. The browser sign-in (no window; the page opens in the owner's own
    browser through stand-ins for the desktop's openers) exists on Linux only; elsewhere the link-and-code sign-in runs
    in a terminal window."""
    return tuple(SIGN_IN_METHODS[kind]) if host_platform() == LINUX else ("code",)


def _default_process_launcher(argv: List[str]) -> int:
    """Starts a browser sign-in with no window. It runs on its own, so it outlives an app restart like a window does."""
    proc = subprocess.Popen(argv, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                            **detached_popen_kwargs(), close_fds=True)
    threading.Thread(target=proc.wait, name="sign-in-reaper", daemon=True).start()
    return int(proc.pid)


class AccountService:
    def __init__(
        self,
        *,
        actor: str,
        state_root: Path,
        registry: Any,
        operator_boundary: Any,
        profiles_root: Optional[Path] = None,
        terminal_launcher: Optional[Callable[[List[str]], int]] = None,
        process_launcher: Optional[Callable[[List[str]], int]] = None,
        browser_opener: Optional[str] = None,
        controller_factory: Optional[Callable[[AccountStore], Any]] = None,
        clock_fn: Callable[[], float] = time.time,
        return_to_app: Optional[Callable[[], Any]] = None,
        sign_in_timeout: float = SIGN_IN_TIMEOUT_SECONDS,
    ) -> None:
        from backend.desktop_focus import return_to_deciplain
        from integration.antigravity_adapter import resolve_antigravity_profile_home

        self.actor = actor
        self.state_root = Path(state_root)
        self.registry = registry
        self.operator_boundary = operator_boundary
        self.store = AccountStore(actor=actor, root=profiles_root, legacy_antigravity_home=resolve_antigravity_profile_home(),
                                  clock_fn=clock_fn)
        self.terminal_launcher = terminal_launcher or _default_terminal_launcher
        self.process_launcher = process_launcher or _default_process_launcher
        self.browser_opener = browser_opener  # None: the desktop's xdg-open, in the owner's own session
        self.controller_factory = controller_factory
        self.clock_fn = clock_fn
        self.return_to_app = return_to_app or return_to_deciplain
        self.sign_in_timeout = float(sign_in_timeout)

    # ---------------- helpers ----------------

    def _controller(self) -> Any:
        if self.controller_factory is not None:
            return self.controller_factory(self.store)
        from integration.operator_cli import _build_external_agent_controller

        ctl = _build_external_agent_controller(store=_ProbeOnlyStore(self.state_root), boundary=self.operator_boundary,  # type: ignore[arg-type]
                                               account_actor=self.actor)
        ctl.account_store = self.store
        return ctl

    def _binary(self, kind: str) -> Optional[str]:
        try:
            return self._controller().get_adapter(kind).binary_path()
        except Exception:  # noqa: BLE001
            return None

    def _profile(self, profile_id: str) -> Dict[str, Any]:
        if not PROFILE_ID_RE.match(str(profile_id or "")):
            raise KeyError(profile_id)
        rec = self.store.get_profile(profile_id)
        if rec is None:
            raise KeyError(profile_id)
        return rec

    def _as_account(self, rec: Dict[str, Any]) -> ActiveAccount:
        return ActiveAccount(kind=rec["kind"], profile_id=rec["profile_id"], label=str(rec.get("label") or ""),
                             home=Path(rec["home"]) if rec.get("home") else None, use_host_copy=bool(rec.get("use_host_copy")),
                             generation=0, activated_at=None)

    # ---------------- active work guard ----------------

    def active_execution(self) -> List[Dict[str, Any]]:
        """Projects with background work running or an outside run queued/running. Read only (no project DB writes)."""
        from integration.local_execution_service import inspect_service_lock

        busy: List[Dict[str, Any]] = []
        for entry in self.registry.list_projects():
            reasons: List[str] = []
            try:
                lock = inspect_service_lock(entry.state_dir)
                if lock.get("locked") and lock.get("pid_alive"):
                    reasons.append("background work is running")
            except Exception as exc:  # noqa: BLE001 - an unreadable lock is reported, never assumed idle
                reasons.append(f"background work state unreadable ({type(exc).__name__})")
            db = Path(entry.db_path)
            if db.exists():
                try:
                    conn = sqlite3.connect(f"file:{db}?mode=ro", uri=True, timeout=5)
                    try:
                        has = conn.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='external_agent_runs'").fetchone()
                        if has:
                            n = conn.execute("SELECT COUNT(*) FROM external_agent_runs WHERE status IN (?, ?)", ACTIVE_RUN_STATUSES).fetchone()[0]
                            if n:
                                reasons.append(f"{n} outside run{'s' if n != 1 else ''} in progress")
                    finally:
                        conn.close()
                except sqlite3.Error as exc:
                    reasons.append(f"run records unreadable ({type(exc).__name__})")
            if reasons:
                busy.append({"project_id": entry.project_id, "label": entry.label, "reasons": reasons})
        return busy

    def _change_lease(self) -> HeldLock:
        """The exclusive lease for a change; a refusal names the project that is working when there is one."""
        try:
            lease = self.store.change_lease()
        except AccountChangeRefused:
            self.ensure_no_active_execution()
            raise
        try:
            self.ensure_no_active_execution()
        except BaseException:
            lease.release()
            raise
        return lease

    def ensure_no_active_execution(self) -> None:
        busy = self.active_execution()
        if busy:
            names = "; ".join(f"{b['label']}: {', '.join(b['reasons'])}" for b in busy)
            raise AccountChangeRefused(
                "Accounts cannot change while work is in progress, so running tasks keep the account they started with. "
                f"Pause or finish background work first ({names})."
            )

    # ---------------- read ----------------

    def _public_profile(self, rec: Dict[str, Any]) -> Dict[str, Any]:
        kind = rec["kind"]
        status = dict(rec.get("status") or {"sign_in": "NOT_CHECKED"})
        out: Dict[str, Any] = {
            "profile_id": rec["profile_id"], "kind": kind, "label": rec.get("label") or "", "builtin": bool(rec.get("builtin")),
            "active": bool(rec.get("active")), "created_at": rec.get("created_at"), "status": status,
            "uses_computer_sign_in": bool(rec.get("use_host_copy")),
            "can_disconnect": not rec.get("use_host_copy"), "can_sign_in": not rec.get("use_host_copy"),
            "models": rec.get("models"), "models_checked_at": rec.get("models_checked_at"),
            "quota_groups": [
                {"name": g.get("name"), "remaining_fraction": g.get("remaining_fraction"), "reset_time": g.get("reset_time")}
                for g in (rec.get("quota_groups") or [])
            ] or None,
        }
        attempt = rec.get("sign_in_attempt")
        out["sign_in_methods"] = list(sign_in_methods(kind))
        if attempt:
            is_open = attempt.get("phase") in SIGN_IN_PHASES_OPEN
            method = str(attempt.get("method") or "code")
            out["sign_in_attempt"] = {
                "phase": attempt.get("phase"), "outcome": attempt.get("outcome"), "started_at": attempt.get("started_at"),
                "ended_at": attempt.get("ended_at"), "method": method,
                "message": self._open_message(kind, attempt) if is_open
                else sign_in_outcome_message(kind, attempt.get("outcome"), signed_in=status.get("sign_in") == "SIGNED_IN", method=method),
            }
        if rec.get("home") and not rec.get("use_host_copy") and not sign_in_sandboxed(kind):  # typed by hand, it would not be in the sandbox
            out["sign_in_command"] = display_command(official_sign_in_argv(kind, Path(rec["home"]), self._cli_name(kind)))
        return out

    @staticmethod
    def _open_message(kind: str, attempt: Dict[str, Any]) -> Optional[str]:
        who = PROVIDER[kind]
        if attempt.get("phase") == "SIGNING_IN":
            tries = int(attempt.get("tries") or 1)
            browser = attempt.get("method") == "browser"
            if tries > 1:
                if browser:
                    return (f"{who} could not be reached, so the sign-in started again by itself (try {tries} of 3). A new sign-in page has "
                            "opened in your browser; use that one, the earlier page no longer works.")
                return (f"{who} could not be reached, so the sign-in started again by itself (try {tries} of 3). Use the new link or code in the "
                        "sign-in window; the earlier one no longer works.")
            return BROWSER_SIGN_IN_STEPS[kind] if browser else SIGN_IN_STEPS[kind]
        if attempt.get("phase") == "RETRYING":
            return (("Your sign-in is saved. " if attempt.get("saved") else "") + f"{who} cannot be reached right now, so Deciplain keeps trying "
                    "to confirm it for up to 10 minutes. You do not need to do anything.")
        return None

    @staticmethod
    def _cli_name(kind: str) -> str:
        return {"codex": "codex", "claude_code": "claude", "antigravity": "agy"}[kind]

    def overview(self) -> Dict[str, Any]:
        profiles = self.store.list_profiles()
        self.resume_sign_ins(profiles)
        busy = self.active_execution()
        kinds = []
        for kind in ACCOUNT_KINDS:
            rows = [self._public_profile(r) for r in profiles if r["kind"] == kind]
            binary = self._binary(kind)
            kinds.append({
                "kind": kind, "display_name": DISPLAY_NAMES[kind], "cli_installed": bool(binary and Path(binary).exists()),
                "cli_command": self._cli_name(kind), "capabilities": CAPABILITIES[kind],
                "active_profile_id": next((r["profile_id"] for r in rows if r["active"]), None),
                "profiles": rows,
            })
        return {"actor_scoped": True, "kinds": kinds, "active_execution": busy, "changes_allowed": not busy,
                "recent_events": self.store.recent_events(10)}

    # ---------------- check (zero inference) ----------------

    def check(self, profile_id: str) -> Dict[str, Any]:
        """The owner's own "Check sign-in": the same checks the watcher runs, and it clears an ended sign-in's message."""
        rec = self._profile(profile_id)
        for wait in (0.0, 1.0, 2.0):  # a check that could not run says nothing about the account, so it is asked again
            time.sleep(wait)
            state = self._check_sign_in(rec)
            if state != "CHECK_FAILED":
                break
        self._read_details(rec)
        attempt = (self.store.get_profile(profile_id) or {}).get("sign_in_attempt") or {}
        if attempt and attempt.get("phase") not in SIGN_IN_PHASES_OPEN and state == "SIGNED_IN":  # else the reason still applies
            self.store.clear_sign_in_attempt(profile_id, attempt.get("attempt_id"))
        return self._public_profile({**(self.store.get_profile(profile_id) or rec), "active": self._is_active(profile_id)})

    def _check_sign_in(self, rec: Dict[str, Any], *, forget_details: bool = False) -> str:
        """Asks the CLI, in the sandbox runs use and with this profile's folder only, whether it is signed in. Saves and
        returns the state. `forget_details`: the account may be a new one, so earlier models and quota no longer count."""
        profile_id, kind = rec["profile_id"], rec["kind"]
        ctl = self._controller()
        binary = None
        try:
            binary = ctl.get_adapter(kind).binary_path()
        except Exception:  # noqa: BLE001
            pass
        status: Dict[str, Any] = {"checked_at": utc_now_iso()}
        if not binary or not Path(binary).exists():
            status.update({"sign_in": "CLI_MISSING", "detail": f"The {DISPLAY_NAMES[kind]} command-line tool is not installed."})
        else:
            try:
                info = ctl.verify_subscription_auth_in_sandbox(kind, account=self._as_account(rec))
                status.update({"sign_in": "SIGNED_IN", "identity_masked": info.get("identity_masked"),
                               "auth_method": info.get("auth_mode"),
                               "plan": info.get("subscriptionType") or info.get("planTier")})
            except PlatformFeatureUnavailable as exc:  # no sandbox to check in: nothing is known about the account
                status.update({"sign_in": "UNVERIFIABLE", "detail": f"Deciplain cannot check this sign-in here, because "
                               f"{DISPLAY_NAMES[kind]} cannot run on this computer. {exc.reason}"[:400]})
            except Exception as exc:  # noqa: BLE001
                msg = scrub_emails(str(exc))
                status["sign_in"] = ("UNVERIFIABLE" if "UNVERIFIABLE" in msg
                                     else "NOT_SIGNED_IN" if "SUBSCRIPTION_AUTH_REQUIRED" in msg else "CHECK_FAILED")
                status["detail"] = msg[:300]
                if status["sign_in"] == "NOT_SIGNED_IN" and rec.get("use_host_copy") and sign_in_sandboxed(kind):
                    status["sign_in"] = "UNVERIFIABLE"  # its sign-in may well exist, where Deciplain does not look
                    status["detail"] = (f"On a Mac, {DISPLAY_NAMES[kind]} keeps this computer's own sign-in in the login Keychain, "
                                        "which Deciplain does not read and its sandbox cannot reach. Connect a separate "
                                        f"{DISPLAY_NAMES[kind]} account here instead.")
                if getattr(exc, "could_not_check", False) or isinstance(exc, subprocess.TimeoutExpired):
                    status.update({"sign_in": "CHECK_FAILED", "detail": f"{PROVIDER[kind]} could not be reached to confirm this sign-in, so "
                                   "nothing is known about it yet. When your internet connection is steady, choose Check sign-in."})
        self.store.record_status(profile_id, status=status, models_checked=forget_details and CAPABILITIES[kind]["models"])
        return str(status["sign_in"])

    def _read_details(self, rec: Dict[str, Any], *, attempts: int = 1) -> None:
        """Models and remaining quota, for a CLI that reports them. What it does not return is said, never filled in."""
        profile_id, kind = rec["profile_id"], rec["kind"]
        status = dict((self.store.get_profile(profile_id) or {}).get("status") or {})
        if status.get("sign_in") != "SIGNED_IN" or not CAPABILITIES[kind]["models"]:
            return
        lm = self._controller().list_models_for_routing(kind, account=self._as_account(rec), attempts=attempts)
        name = DISPLAY_NAMES[kind]
        models = [m["model_id"] for m in lm.get("models") or []] if lm.get("ok") else None
        groups = lm.get("quota_groups") if lm.get("ok") else None
        missing = " or ".join(w for w, got in (("its models", models), ("the remaining quota", groups)) if not got)
        if missing:
            status["note"] = f"Signed in, but {name} did not return {missing} this time. Choose Check sign-in to ask again."
        self.store.record_status(profile_id, status=status, models=models, quota=lm.get("quota") if models else None,
                                 quota_groups=groups, models_checked=True)

    def _is_active(self, profile_id: str) -> bool:
        rec = self.store.get_profile(profile_id)
        if rec is None:
            return False
        acc = self.store.resolve_active(rec["kind"])
        return bool(acc and acc.profile_id == profile_id)

    # ---------------- connect / sign in ----------------

    def _launch_sign_in(self, rec: Dict[str, Any], *, active: bool = False, method: Optional[str] = None) -> Dict[str, Any]:
        """Opens the official sign-in and starts watching it. The sign-in holds a lock until the command ends: while an
        account in use is being signed in to, no work can start; another account cannot be switched to or removed until its
        sign-in is done. `method`: see SIGN_IN_METHODS; by default the CLI's usual one (Antigravity: browser)."""
        kind, profile_id = rec["kind"], rec["profile_id"]
        method = method or sign_in_methods(kind)[0]
        if method not in sign_in_methods(kind):
            raise AccountChangeRefused(f"{DISPLAY_NAMES[kind]} cannot be signed in to that way from Deciplain.")
        binary = self._binary(kind)
        home = Path(rec["home"])
        shown = display_command(official_sign_in_argv(kind, home, self._cli_name(kind)))
        if not binary or not Path(binary).exists():
            return {"launched": False, "command": shown, "reason": f"The {DISPLAY_NAMES[kind]} command-line tool is not installed."}
        attempt = self.store.begin_sign_in_attempt(profile_id, method=method)
        attempt_id = attempt["attempt_id"]
        run_path = self.store.sign_in_run_path(attempt_id)
        cli = official_sign_in_argv(kind, home, binary, method=method)
        if sign_in_sandboxed(kind):
            from integration.external_agent_controller import build_isolated_sign_in_argv

            try:
                cli = build_isolated_sign_in_argv(inner_argv=cli[cli.index(binary):], agent_kind=kind, home=home,
                                                  binary_path=Path(binary), work_dir=self._sandbox_dir(run_path))
            except Exception as exc:  # noqa: BLE001 - never signed in to another way
                self.store.clear_sign_in_attempt(profile_id, attempt_id)
                why = exc.reason if isinstance(exc, PlatformFeatureUnavailable) else f"({type(exc).__name__})"
                return {"launched": False, "command": shown, "reason": f"On this Mac, {DISPLAY_NAMES[kind]} signs in inside the "
                        f"same sandbox its work runs in, and that sandbox is not available here, so the sign-in was not "
                        f"started. {why}"}
        inner = sign_in_runner_argv(cli, kind=kind, home=home, run_path=run_path,
                                    lock_path=self.store.sign_in_lock_path(profile_id, active=active), timeout=self.sign_in_timeout,
                                    method=method, opener=self.browser_opener)
        if method == "browser":
            try:
                self.process_launcher(inner)
            except Exception as exc:  # noqa: BLE001
                self.store.clear_sign_in_attempt(profile_id, attempt_id)
                return {"launched": False, "command": shown, "reason": f"The sign-in could not be started ({type(exc).__name__}). "
                        "Choose Sign in with a code."}
            self._watch(profile_id, attempt_id)
            return {"launched": True, "command": shown, "reason": None, "method": method}
        term = terminal_argv(inner, f"Sign in to {DISPLAY_NAMES[kind]} for Deciplain")
        if term is None:
            self.store.clear_sign_in_attempt(profile_id, attempt_id)
            return {"launched": False, "command": shown, "reason": "No terminal app was found. Run the command yourself, then choose Check sign-in."}
        try:
            self.terminal_launcher(term)
        except Exception as exc:  # noqa: BLE001
            if not run_path.exists():  # otherwise the window did open and its command has already ended: the watcher reports it
                self.store.clear_sign_in_attempt(profile_id, attempt_id)
                return {"launched": False, "command": shown, "reason": f"The terminal could not be opened ({type(exc).__name__})."}
        self._watch(profile_id, attempt_id)
        return {"launched": True, "command": shown, "reason": None, "method": method}

    def _refuse_where_agents_cannot_run(self, kind: str) -> None:
        refused = agents_refused_here()
        if refused:
            raise AccountChangeRefused(f"{DISPLAY_NAMES[kind]} cannot run on this computer, so Deciplain does not sign in to it "
                                       f"here. {refused}")

    def connect(self, kind: str, label: str, method: Optional[str] = None) -> Dict[str, Any]:
        if kind not in ACCOUNT_KINDS:
            raise KeyError(kind)
        self._refuse_where_agents_cannot_run(kind)
        if method is not None and method not in sign_in_methods(kind):
            raise AccountChangeRefused(f"{DISPLAY_NAMES[kind]} cannot be signed in to that way from Deciplain.")
        rec = self.store.create_profile(kind, label)
        launch = self._launch_sign_in(rec, method=method)
        return {"profile": self._public_profile({**(self.store.get_profile(rec["profile_id"]) or rec), "active": False}), "sign_in": launch}

    def sign_in(self, profile_id: str, method: Optional[str] = None) -> Dict[str, Any]:
        rec = self._profile(profile_id)
        self._refuse_where_agents_cannot_run(rec["kind"])
        if rec.get("use_host_copy"):
            raise AccountChangeRefused(f"This uses your computer's own {DISPLAY_NAMES[rec['kind']]} sign-in. Sign in or out with "
                                       f"{DISPLAY_NAMES[rec['kind']]} itself, or connect a separate account here.")
        if method is not None and method not in sign_in_methods(rec["kind"]):
            raise AccountChangeRefused(f"{DISPLAY_NAMES[rec['kind']]} cannot be signed in to that way from Deciplain.")
        attempt = rec.get("sign_in_attempt") or {}
        if self._attempt_open(rec) and method == "code" and attempt.get("method") == "browser" and attempt.get("phase") == "SIGNING_IN":
            self._end_browser_sign_in(profile_id, attempt["attempt_id"])  # "Use a code instead"
            rec = self._profile(profile_id)
        elif self._attempt_open(rec):
            raise AccountChangeRefused("A sign-in for this account is already open. Finish it, or cancel it first.")
        active = self._is_active(profile_id)
        if active:
            self._change_lease().release()  # signing in again rewrites the folder running tasks use; the sign-in then holds it
        launch = self._launch_sign_in(rec, active=active, method=method)
        return {"profile": self._public_profile({**(self.store.get_profile(profile_id) or rec), "active": active}), "sign_in": launch}

    def _end_browser_sign_in(self, profile_id: str, attempt_id: str, wait: float = 10.0) -> None:
        """Stops an open browser sign-in so another way can start. Its lock must be free first, or the new one would find
        the account busy; the old attempt is replaced, so its watcher stops reporting."""
        run_path = self.store.sign_in_run_path(attempt_id)
        Path(f"{run_path}.cancel").touch(mode=0o600)
        end = time.monotonic() + wait
        while time.monotonic() < end:
            held = try_flock(Path(f"{run_path}.alive"), exclusive=True)
            if held is not None:
                held.release()
                break
            time.sleep(0.1)
        else:
            raise AccountChangeRefused("The browser sign-in is still stopping. Try again in a moment.")
        self.store.update_sign_in_attempt(profile_id, attempt_id, phase="ENDED", outcome="CANCELLED", ended_at=utc_now_iso())

    def reopen_sign_in_page(self, profile_id: str) -> Dict[str, Any]:
        """Opens the open browser sign-in's page again (the address is known only to the sign-in itself)."""
        attempt = self._profile(profile_id).get("sign_in_attempt") or {}
        if attempt.get("phase") != "SIGNING_IN" or attempt.get("method") != "browser":
            raise AccountChangeRefused("There is no open browser sign-in for this account.")
        Path(f"{self.store.sign_in_run_path(attempt['attempt_id'])}.reopen").touch(mode=0o600)
        return {"reopening": True}

    def cancel_sign_in(self, profile_id: str) -> Dict[str, Any]:
        """Asks the open sign-in window to stop its command and close, or stops checking an unreachable provider again."""
        rec = self._profile(profile_id)
        attempt = rec.get("sign_in_attempt") or {}
        if attempt.get("phase") == "RETRYING":
            self.store.update_sign_in_attempt(profile_id, attempt["attempt_id"], phase="ENDED", outcome="CHECK_FAILED", ended_at=utc_now_iso())
            return {"cancelling": True}
        if attempt.get("phase") != "SIGNING_IN":
            raise AccountChangeRefused("There is no open sign-in to cancel for this account.")
        run_path = self.store.sign_in_run_path(attempt["attempt_id"])
        Path(f"{run_path}.cancel").touch(mode=0o600)
        self._watch(profile_id, attempt["attempt_id"])
        return {"cancelling": True}

    # ---------------- watching an open sign-in ----------------

    def _attempt_open(self, rec: Dict[str, Any]) -> bool:
        return (rec.get("sign_in_attempt") or {}).get("phase") in SIGN_IN_PHASES_OPEN

    def _watch(self, profile_id: str, attempt_id: str) -> None:
        SIGN_IN_WATCHERS.start(f"{self.store.user_dir}|{profile_id}|{attempt_id}", lambda: self._follow_sign_in(profile_id, attempt_id))

    def resume_sign_ins(self, profiles: Optional[List[Dict[str, Any]]] = None) -> None:
        """Picks up a sign-in that was open when the app stopped (the window and its result file outlive the app)."""
        for rec in profiles if profiles is not None else self.store.list_profiles():
            if self._attempt_open(rec):
                self._watch(rec["profile_id"], rec["sign_in_attempt"]["attempt_id"])

    def _wait_for_window(self, run_path: Path, on_try: Callable[[int], Any]) -> Dict[str, Any]:
        """The window's result, or why there is none. Never trusted as proof of a sign-in."""
        def read() -> Dict[str, Any]:
            try:
                doc = json.loads(run_path.read_text(encoding="utf-8"))
                return doc if isinstance(doc, dict) else {}
            except (OSError, ValueError):
                return {}

        def gone() -> bool:
            held = try_flock(Path(f"{run_path}.alive"), exclusive=True)
            if held is None:
                return False
            held.release()
            return True

        begun = time.monotonic()
        tries = 1
        while True:
            doc = read()
            if int(doc.get("tries") or 1) > tries:  # a new try has its own time limit
                tries, begun = int(doc["tries"]), time.monotonic()
                on_try(tries)
            if doc.get("state") == "ENDED":
                return doc
            waited = time.monotonic() - begun
            if doc.get("state") == "RUNNING":
                if gone():
                    doc = read()
                    return doc if doc.get("state") == "ENDED" else {"reason": "WINDOW_CLOSED"}
            elif waited > WINDOW_START_SECONDS:
                return {"reason": "NOT_STARTED"}
            elif Path(f"{run_path}.cancel").exists() and waited > 2.0:
                return {"reason": "CANCELLED_IN_APP"}
            if waited > self.sign_in_timeout + 120.0:  # the window's own limit should have ended it long before
                Path(f"{run_path}.cancel").touch(mode=0o600)
                return {"reason": "TIMED_OUT"}
            time.sleep(0.25)

    def _follow_sign_in(self, profile_id: str, attempt_id: str) -> None:
        def update(**changes: Any) -> bool:
            return self.store.update_sign_in_attempt(profile_id, attempt_id, **changes)

        try:
            rec = self._profile(profile_id)
            attempt = rec.get("sign_in_attempt") or {}
            if attempt.get("attempt_id") != attempt_id:
                return
            run_path = self.store.sign_in_run_path(attempt_id)
            reason, saved, tries = "FINISHED", bool(attempt.get("saved")), int(attempt.get("tries") or 1)
            was_signed_in = (rec.get("status") or {}).get("sign_in") == "SIGNED_IN"
            if attempt.get("phase") == "SIGNING_IN":
                result = self._wait_for_window(run_path, lambda n: update(tries=n))
                tries = int(result.get("tries") or tries)
                reason, saved = str(result.get("reason") or "FAILED"), result.get("saved") is True
                if not update(phase="VERIFYING", outcome=reason, saved=saved, tries=tries):
                    return
                if reason not in ("WINDOW_CLOSED", "CANCELLED_IN_APP", "NOT_STARTED"):  # the owner is elsewhere only then
                    try:
                        self.return_to_app()
                    except Exception:  # noqa: BLE001 - a convenience; the result is on the page either way
                        LOG.info("could not bring the Deciplain window to the front")
            else:
                reason = str(attempt.get("outcome") or "FINISHED")
            self._remove_run_files(run_path)
            finished = reason in ("FINISHED", "SAVED_STILL_OPEN")
            new_sign_in = finished or saved or not was_signed_in  # if it checks out, it is this window's sign-in

            # Only a check that could not run is repeated; "not signed in" is an answer. A new sign-in is worth the full time;
            # after a failed one, only the state of the sign-in there was before is in question.
            give_up = time.monotonic() + (RETRY_CHECK_SECONDS if finished or saved else 15.0)
            for n in range(1000):
                state = self._check_sign_in(rec, forget_details=new_sign_in)
                wait = RETRY_WAITS[min(n, len(RETRY_WAITS) - 1)]
                if state != "CHECK_FAILED" or time.monotonic() + wait > give_up:
                    break
                if n == 0 and (finished or saved):
                    update(phase="RETRYING")
                time.sleep(wait)
                now = self._profile(profile_id).get("sign_in_attempt") or {}
                if now.get("attempt_id") != attempt_id or now.get("phase") == "ENDED":
                    return  # the owner stopped it, or started another sign-in
            if state == "SIGNED_IN":
                if not update(phase="READING_DETAILS"):
                    return
                try:
                    self._read_details(rec, attempts=3)
                except KeyError:
                    raise
                except Exception as exc:  # noqa: BLE001 - the sign-in itself is confirmed
                    LOG.warning("account details could not be read (%s)", type(exc).__name__)
                outcome = "SIGNED_IN" if new_sign_in else reason
            elif finished:
                outcome = "NOT_CONFIRMED" if state == "NOT_SIGNED_IN" else "CHECK_FAILED"
            else:
                outcome = reason
            outcome = "CANCELLED" if outcome == "CANCELLED_IN_APP" else outcome
            if update(phase="ENDED", outcome=outcome, ended_at=utc_now_iso()):
                self.store.note_sign_in_result(rec["kind"], profile_id, outcome=outcome, reason=reason, tries=tries, saved=saved,
                                               method=str(attempt.get("method") or "code"))
        except KeyError:
            return  # the profile was removed meanwhile
        except Exception as exc:  # noqa: BLE001 - never leaves the page waiting for ever
            LOG.warning("sign-in follow-up failed (%s)", type(exc).__name__)
            try:
                update(phase="ENDED", outcome="CHECK_FAILED", ended_at=utc_now_iso())
            except Exception:  # noqa: BLE001
                pass

    @staticmethod
    def _sandbox_dir(run_path: Path) -> Path:
        """The sandboxed sign-in's own folders (an empty working folder, its home and temporary files)."""
        return run_path.with_suffix(".sandbox")

    @staticmethod
    def _remove_run_files(run_path: Path) -> None:
        shutil.rmtree(AccountService._sandbox_dir(run_path), ignore_errors=True)
        if not run_path.exists():  # its command never started: should the window still appear, it must stop at once
            try:
                Path(f"{run_path}.cancel").touch(mode=0o600)
            except OSError:
                pass
            return
        for suffix in ("", ".alive", ".cancel", ".reopen"):
            try:
                Path(f"{run_path}{suffix}").unlink(missing_ok=True)
            except OSError:
                pass

    # ---------------- switch / disconnect ----------------

    def activate(self, profile_id: str) -> Dict[str, Any]:
        if (self._profile(profile_id).get("sign_in_attempt") or {}).get("phase") in ("SIGNING_IN", "VERIFYING", "RETRYING"):
            raise AccountChangeRefused("A sign-in for this account is still open or being checked. Finish or cancel it, then try again.")
        self.ensure_no_active_execution()
        checked = self.check(profile_id)  # a fresh zero-inference check of the account being switched to
        if checked["status"].get("sign_in") == "CHECK_FAILED":
            raise AccountChangeRefused("Deciplain could not check that account just now, so it did not switch to it. Try again in a moment.")
        if checked["status"].get("sign_in") != "SIGNED_IN":
            raise AccountChangeRefused("That account is not signed in, so Deciplain will not switch to it. "
                                       "Sign in first, then check it again.")
        acc = self.store.activate(profile_id, ensure_no_active_execution=self.ensure_no_active_execution)
        return {"active": {"kind": acc.kind, "profile_id": acc.profile_id, "label": acc.label, "generation": acc.generation},
                "profile": self._public_profile({**(self.store.get_profile(profile_id) or {}), "active": True}),
                "routing_refreshed": True}

    def disconnect(self, profile_id: str) -> Dict[str, Any]:
        rec = self._profile(profile_id)
        if rec.get("use_host_copy"):
            raise AccountChangeRefused("This computer's own sign-in is not managed by Deciplain and cannot be disconnected here. "
                                       "Switch to another account instead.")
        if self._attempt_open(rec):
            raise AccountChangeRefused("A sign-in for this account is still open or being checked. Finish or cancel it, then try again.")
        # Signing out and forgetting the profile are one change: no work can start on it in between.
        active = self._is_active(profile_id)
        if active:
            self._change_lease().release()  # names the project that is working, if any
        with self.store.removal_lease(profile_id):
            if active:
                self.ensure_no_active_execution()
            kind = rec["kind"]
            binary = self._binary(kind)
            sign_out: Dict[str, Any] = {"ran": False}
            home = Path(rec["home"]) if rec.get("home") else None
            if binary and Path(binary).exists() and home is not None and home.exists():
                try:
                    r = subprocess.run(official_sign_out_argv(kind, home, binary), capture_output=True, text=True, timeout=45,
                                       stdin=subprocess.DEVNULL)
                    sign_out = {"ran": True, "ok": r.returncode == 0,
                                "detail": scrub_emails(((r.stdout or "") + " " + (r.stderr or "")).strip())[:200]}
                except (OSError, subprocess.TimeoutExpired) as exc:
                    sign_out = {"ran": True, "ok": False, "detail": type(exc).__name__}
            removed = self.store.remove(profile_id, ensure_no_active_execution=self.ensure_no_active_execution, held=True)
        return {"removed": removed, "sign_out": sign_out}
