"""Connected accounts for the outside executors (Codex, Claude Code, Antigravity).

Each owner (session actor) has their own account profiles. A profile is a private folder (0700) that the executor's
own CLI signs in to with its official sign-in command; Deciplain never reads, copies or prints the token files the CLI
keeps there. Exactly one profile per executor is active; runs mount only the active profile's folder in their sandbox.

Built-in defaults keep the earlier behaviour when the owner has made no choice:
  * codex / claude_code: "This computer's sign-in" - the CLI's own sign-in on this computer, copied into the run's
    private home for each run (as before). Deciplain never signs it out.
  * antigravity: "Deciplain profile" - the private profile the owner signed in earlier
    (resolve_antigravity_profile_home()).

Rules this module enforces:
  * Account changes are made only by the owner (the API asks for a step-up confirmation); nothing here switches on
    its own, and nothing rotates accounts when a quota runs out.
  * Changes are refused while any execution is active (the caller passes the check; see AccountChangeRefused).
  * accounts.json holds no tokens, passwords or full email addresses: only labels, a masked identity, status, model
    lists and quota snapshots. Each change bumps a per-executor generation so cached routing facts are refreshed.
  * Each actor's profiles live under users/<actor>/; one actor's profiles are never listed or used for another.
  * Work and account changes exclude each other (users/<actor>/.execution.lock): workers and runs hold it shared for as
    long as they use the accounts, an account change holds it exclusively. The kernel releases it if a process dies.
"""

from __future__ import annotations

import contextlib
import glob
import hashlib
import hmac
import json
import os
import re
import secrets
import shutil
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable, Dict, Iterator, List, Optional
from backend.platform_support.locks import lock_fd, unlock_fd
from backend.platform_support.desktop import terminal_argv as _platform_terminal_argv
from backend.platform_support.file_security import cloexec_flag

ACCOUNT_KINDS = ("codex", "claude_code", "antigravity")
PROFILES_ROOT_ENV = "DECIPLAIN_EXECUTOR_PROFILES_ROOT"
DEFAULT_ACTOR = "local_owner"
COMPUTER_PROFILE_ID = "computer"  # codex / claude_code built-in: this computer's own CLI sign-in, copied per run
DECIPLAIN_AGY_PROFILE_ID = "deciplain"  # antigravity built-in: the private profile signed in earlier
STATE_VERSION = 1
MAX_EVENTS = 200
MAX_LABEL = 60

DISPLAY_NAMES = {"codex": "Codex", "claude_code": "Claude Code", "antigravity": "Antigravity"}
# Where the CLI keeps its sign-in inside a Deciplain profile folder (the folder the sandbox mounts).
PROFILE_SUBDIR = {"codex": "codex_home", "claude_code": "claude_config", "antigravity": "home"}
# Provider API-key variables removed from the sign-in window, so the official sign-in never picks an API-key route.
API_KEY_ENV_VARS = (
    "OPENAI_API_KEY", "OPENAI_BASE_URL", "CODEX_API_KEY", "ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL",
    "CLAUDE_CODE_USE_BEDROCK", "CLAUDE_CODE_USE_VERTEX", "GEMINI_API_KEY", "GOOGLE_API_KEY",
    "GOOGLE_APPLICATION_CREDENTIALS", "GOOGLE_GENAI_USE_VERTEXAI", "FLOODGATE_API_KEY",
)

SIGN_IN_STATES = ("SIGNED_IN", "NOT_SIGNED_IN", "UNVERIFIABLE", "CHECK_FAILED", "CLI_MISSING", "NOT_CHECKED")


class AccountStateUnreadable(RuntimeError):
    """accounts.json exists but cannot be trusted; nothing falls back to another account."""


class AccountChangeRefused(RuntimeError):
    """An account change that would affect active work, or is otherwise not allowed. The message is owner-facing."""


class AccountChangeInProgress(RuntimeError):
    """Work cannot start yet: an account change (or a sign-in window for an account in use) is still open."""


class HeldLock:
    """One flock. Released by release(), by leaving the `with` block, or by the kernel when the process ends."""

    def __init__(self, fd: int) -> None:
        self._fd: Optional[int] = fd

    def release(self) -> None:
        fd, self._fd = self._fd, None
        if fd is not None:
            with contextlib.suppress(OSError):
                unlock_fd(fd)
            with contextlib.suppress(OSError):
                os.close(fd)

    def __enter__(self) -> "HeldLock":
        return self

    def __exit__(self, *_exc: Any) -> None:
        self.release()


def try_flock(path: Path, *, exclusive: bool) -> Optional[HeldLock]:
    """The lock on `path`, or None when someone else holds it in a way that conflicts. Never waits."""
    fd = os.open(str(path), os.O_RDWR | os.O_CREAT | cloexec_flag(), 0o600)
    try:
        lock_fd(fd, exclusive=exclusive, blocking=False)
    except BlockingIOError:
        os.close(fd)
        return None
    except BaseException:
        os.close(fd)
        raise
    return HeldLock(fd)


def utc_now_iso() -> str:
    from datetime import datetime, timezone

    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")


ACTOR_ENV = "DECIPLAIN_ACCOUNT_ACTOR"


def resolve_account_actor(actor: Optional[str] = None) -> str:
    """Whose accounts a process uses: the given actor, else DECIPLAIN_ACCOUNT_ACTOR, else the local owner. (A worker
    started for another user's project must be started with that user's actor.)"""
    return str(actor or os.environ.get(ACTOR_ENV, "") or DEFAULT_ACTOR).strip() or DEFAULT_ACTOR


def profiles_root() -> Path:
    v = os.environ.get(PROFILES_ROOT_ENV, "").strip()
    return Path(v).expanduser() if v else Path.home() / ".local" / "state" / "deciplain_executor_profiles"


def actor_dir_name(actor: str) -> str:
    """A folder name for an actor id: readable, and never able to climb out of users/."""
    a = str(actor or "").strip() or DEFAULT_ACTOR
    clean = re.sub(r"[^A-Za-z0-9_.-]", "_", a).strip(".") or "actor"
    if clean != a:
        clean = f"{clean[:40]}_{hashlib.sha256(a.encode('utf-8')).hexdigest()[:10]}"
    return clean[:64]


_EMAIL_RE = re.compile(r"([A-Za-z0-9._%+-]+)@([A-Za-z0-9.-]+\.[A-Za-z]{2,})")


def find_email(text: str) -> str:
    m = _EMAIL_RE.search(text or "")
    return m.group(0) if m else ""


def mask_email(text: str) -> Optional[str]:
    """`someone@example.com` -> `s•••@example.com`. Only the masked form is ever stored or shown."""
    m = _EMAIL_RE.search(text or "")
    if not m:
        return None
    local, domain = m.group(1), m.group(2)
    return f"{local[:1]}•••@{domain.lower()}"


def scrub_emails(text: str) -> str:
    return _EMAIL_RE.sub(lambda m: mask_email(m.group(0)) or "<account>", text or "")


@dataclass(frozen=True)
class ActiveAccount:
    """What a run uses for one executor. `home` None with `use_host_copy` means the earlier per-run copy of this
    computer's sign-in (codex / claude_code); `home` None without it means the controller's own default folder."""

    kind: str
    profile_id: str
    label: str
    home: Optional[Path]
    use_host_copy: bool
    generation: int
    activated_at: Optional[str]

    @property
    def token(self) -> str:
        return f"{self.profile_id}:{self.generation}"


class AccountStore:
    """One actor's connected-account profiles. Reads never write; writes hold an exclusive file lock."""

    def __init__(
        self,
        *,
        actor: str = DEFAULT_ACTOR,
        root: Optional[Path] = None,
        legacy_antigravity_home: Optional[Path] = None,
        clock_fn: Callable[[], float] = time.time,
    ) -> None:
        self.actor = str(actor or DEFAULT_ACTOR)
        self.root = Path(root).expanduser() if root is not None else profiles_root()
        self.user_dir = self.root / "users" / actor_dir_name(self.actor)
        self.state_path = self.user_dir / "accounts.json"
        self.lock_path = self.user_dir / ".accounts.lock"
        self.execution_lock_path = self.user_dir / ".execution.lock"
        self.identity_salt_path = self.user_dir / ".identity_salt"
        if legacy_antigravity_home is None:
            from integration.antigravity_adapter import resolve_antigravity_profile_home

            legacy_antigravity_home = resolve_antigravity_profile_home()
        self.legacy_antigravity_home = Path(legacy_antigravity_home).expanduser()
        self.clock_fn = clock_fn

    # ---------------- work and account changes exclude each other ----------------

    def execution_lease(self, *, wait_seconds: float = 60.0, stop_fn: Optional[Callable[[], bool]] = None) -> HeldLock:
        """Held (shared) by a worker from before it starts until it stops, and by every dispatch and run. While anyone
        holds it no account can change. Waits a bounded time for a change that is under way, then raises."""
        self._ensure_dirs()
        deadline = time.monotonic() + max(0.0, float(wait_seconds))
        while True:
            held = try_flock(self.execution_lock_path, exclusive=False)
            if held is not None:
                return held
            if time.monotonic() >= deadline or (stop_fn is not None and stop_fn()):
                raise AccountChangeInProgress(
                    "ACCOUNT_CHANGE_IN_PROGRESS: an account is being changed, or a sign-in window for an account in use is "
                    "still open. Finish or close it, then start the work again. No work was started."
                )
            time.sleep(0.05)

    def change_lease(self) -> HeldLock:
        """Held (exclusive) for the whole of an account change. Refused at once while any work holds the accounts."""
        self._ensure_dirs()
        held = try_flock(self.execution_lock_path, exclusive=True)
        if held is None:
            raise AccountChangeRefused(
                "Accounts cannot change while work is in progress or another account change is open. "
                "Pause or finish background work, or close the open sign-in window, then try again."
            )
        return held

    def sign_in_lock_path(self, profile_id: str, *, active: bool) -> Path:
        """The lock a sign-in window holds until its command ends: for an account in use, the execution lock itself (no
        work may run on a folder that is being signed in to); otherwise one for that profile only."""
        if active:
            return self.execution_lock_path
        return self.user_dir / f".sign_in_{re.sub(r'[^A-Za-z0-9_]', '_', profile_id)}.lock"

    def profile_lease(self, profile_id: str) -> HeldLock:
        """Held while one profile is signed in to, switched to or removed, so those cannot overlap."""
        self._ensure_dirs()
        held = try_flock(self.sign_in_lock_path(profile_id, active=False), exclusive=True)
        if held is None:
            raise AccountChangeRefused("A sign-in window or another change for this account is still open. Finish or close it, "
                                       "then try again.")
        return held

    # ---------------- which sign-in is behind a profile (nothing secret is read or kept) ----------------

    def _identity_salt(self) -> bytes:
        with self._locked(exclusive=True):
            try:
                salt = self.identity_salt_path.read_bytes()
            except FileNotFoundError:
                salt = b""
            if len(salt) < 32:
                salt = secrets.token_bytes(32)
                fd = os.open(str(self.identity_salt_path), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
                with os.fdopen(fd, "wb") as fh:
                    fh.write(salt)
            return salt

    def identity_fingerprint(self, kind: str, identity: str) -> Optional[str]:
        """A keyed hash of the identity the CLI's own status command reported: enough to tell two sign-ins apart, and
        useless without this user's private salt. The identity itself is never stored."""
        ident = str(identity or "").strip().lower()
        if not ident:
            return None
        return hmac.new(self._identity_salt(), f"{kind}|{ident}".encode("utf-8"), hashlib.sha256).hexdigest()[:32]

    def credential_marker(self, account: "ActiveAccount") -> Optional[str]:
        """Codex does not report who is signed in, so a new sign-in is recognised by its sign-in file having been
        rewritten: file metadata only (never opened). A token refresh also rewrites it, which only costs a fresh session."""
        if account.kind != "codex":
            return None
        home = account.home if account.home is not None else (Path.home() / ".codex" if account.use_host_copy else None)
        if home is None:
            return None
        try:
            st = (Path(home) / "auth.json").stat()
        except OSError:
            return None
        return self.identity_fingerprint("codex-sign-in-file", f"{st.st_dev}:{st.st_ino}:{st.st_mtime_ns}:{st.st_size}")

    # ---------------- storage ----------------

    def _ensure_dirs(self) -> None:
        for d in (self.root, self.root / "users", self.user_dir):
            d.mkdir(parents=True, exist_ok=True)
            with contextlib.suppress(OSError):
                os.chmod(d, 0o700)

    @contextlib.contextmanager
    def _locked(self, exclusive: bool) -> Iterator[None]:
        if not exclusive and not self.user_dir.exists():
            yield
            return
        self._ensure_dirs()
        fd = os.open(str(self.lock_path), os.O_RDWR | os.O_CREAT, 0o600)
        try:
            lock_fd(fd, exclusive=exclusive)
            yield
        finally:
            with contextlib.suppress(OSError):
                unlock_fd(fd)
            os.close(fd)

    def _empty_state(self) -> Dict[str, Any]:
        return {"version": STATE_VERSION, "actor": self.actor, "profiles": {}, "active": {}, "generation": {},
                "activated_at": {}, "builtin_removed": [], "events": []}

    def _read_unlocked(self) -> Dict[str, Any]:
        """No file: the built-in defaults. A file that exists but cannot be read, or belongs to another actor, stops
        everything that needs an account (fail closed) instead of silently falling back to other accounts."""
        if not self.state_path.exists():
            return self._empty_state()
        try:
            doc = json.loads(self.state_path.read_text(encoding="utf-8"))
        except (OSError, ValueError) as exc:
            raise AccountStateUnreadable(f"ACCOUNTS_FILE_UNREADABLE: {self.state_path} ({type(exc).__name__}). "
                                         "No account is used until it is repaired or removed.") from exc
        if not isinstance(doc, dict) or doc.get("actor") not in (None, self.actor):
            raise AccountStateUnreadable(f"ACCOUNTS_FILE_UNREADABLE: {self.state_path} does not belong to this user.")
        base = self._empty_state()
        base.update({k: doc[k] for k in base if k in doc and isinstance(doc[k], type(base[k]))})
        return base

    def _write_unlocked(self, state: Dict[str, Any]) -> None:
        self._ensure_dirs()
        state["events"] = list(state.get("events") or [])[-MAX_EVENTS:]
        tmp = self.state_path.with_name(f".accounts.{secrets.token_hex(4)}.tmp")
        fd = os.open(str(tmp), os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            json.dump(state, fh, indent=2, sort_keys=True)
        os.replace(tmp, self.state_path)

    def read_state(self) -> Dict[str, Any]:
        with self._locked(exclusive=False):
            return self._read_unlocked()

    # ---------------- profiles ----------------

    def _builtin_profiles(self, state: Dict[str, Any]) -> Dict[str, Dict[str, Any]]:
        out: Dict[str, Dict[str, Any]] = {}
        removed = set(state.get("builtin_removed") or [])
        for kind in ("codex", "claude_code"):
            pid = f"{kind}:{COMPUTER_PROFILE_ID}"
            out[pid] = {"profile_id": pid, "kind": kind, "label": "This computer's sign-in", "builtin": True,
                        "managed": False, "home": None, "use_host_copy": True, "created_at": None}
        pid = f"antigravity:{DECIPLAIN_AGY_PROFILE_ID}"
        if pid not in removed:
            out[pid] = {"profile_id": pid, "kind": "antigravity", "label": "Deciplain profile", "builtin": True,
                        "managed": self._is_inside_root(self.legacy_antigravity_home), "home": str(self.legacy_antigravity_home),
                        "use_host_copy": False, "created_at": None}
        # Stored status of built-ins is kept in state["profiles"] under the same id.
        for pid, rec in out.items():
            saved = (state.get("profiles") or {}).get(pid) or {}
            for k in ("status", "models", "quota", "quota_groups", "models_checked_at", "label_override", "sign_in_attempt"):
                if k in saved:
                    rec[k] = saved[k]
            if rec.get("label_override"):
                rec["label"] = rec["label_override"]
        return out

    def _all_profiles(self, state: Dict[str, Any]) -> Dict[str, Dict[str, Any]]:
        out = self._builtin_profiles(state)
        for pid, rec in (state.get("profiles") or {}).items():
            if pid in out or rec.get("builtin"):
                continue
            out[pid] = dict(rec)
        return out

    def _default_profile_id(self, kind: str, profiles: Dict[str, Dict[str, Any]]) -> Optional[str]:
        pid = f"{kind}:{COMPUTER_PROFILE_ID}" if kind in ("codex", "claude_code") else f"antigravity:{DECIPLAIN_AGY_PROFILE_ID}"
        return pid if pid in profiles else None

    def _is_inside_root(self, p: Path) -> bool:
        try:
            Path(p).resolve().relative_to(self.root.resolve())
            return True
        except (ValueError, OSError):
            return False

    def list_profiles(self, kind: Optional[str] = None) -> List[Dict[str, Any]]:
        state = self.read_state()
        profiles = self._all_profiles(state)
        rows = [dict(r) for r in profiles.values() if kind is None or r["kind"] == kind]
        for r in rows:
            r["active"] = self._active_id(state, r["kind"], profiles) == r["profile_id"]
        rows.sort(key=lambda r: (ACCOUNT_KINDS.index(r["kind"]), not r.get("builtin"), r.get("created_at") or "", r["profile_id"]))
        return rows

    def get_profile(self, profile_id: str) -> Optional[Dict[str, Any]]:
        state = self.read_state()
        rec = self._all_profiles(state).get(profile_id)
        return dict(rec) if rec else None

    def _active_id(self, state: Dict[str, Any], kind: str, profiles: Dict[str, Dict[str, Any]]) -> Optional[str]:
        pid = (state.get("active") or {}).get(kind)
        if pid and pid in profiles and profiles[pid]["kind"] == kind:
            return pid
        return self._default_profile_id(kind, profiles)

    def resolve_active(self, kind: str) -> Optional[ActiveAccount]:
        """The profile runs of `kind` use now. None only when every Antigravity profile was disconnected."""
        if kind not in ACCOUNT_KINDS:
            raise ValueError(f"Unknown executor {kind!r}")
        state = self.read_state()
        profiles = self._all_profiles(state)
        pid = self._active_id(state, kind, profiles)
        if pid is None:
            return None
        rec = profiles[pid]
        return ActiveAccount(
            kind=kind, profile_id=pid, label=str(rec.get("label") or ""),
            home=Path(rec["home"]) if rec.get("home") else None, use_host_copy=bool(rec.get("use_host_copy")),
            generation=int((state.get("generation") or {}).get(kind) or 0),
            activated_at=(state.get("activated_at") or {}).get(kind),
        )

    def generation_token(self, kind: str) -> str:
        acc = self.resolve_active(kind)
        return acc.token if acc else "none:0"

    # ---------------- changes (owner only; caller checks active execution) ----------------

    def _event(self, state: Dict[str, Any], action: str, kind: str, profile_id: str, **extra: Any) -> None:
        state.setdefault("events", []).append({"at": utc_now_iso(), "action": action, "kind": kind, "profile_id": profile_id, **extra})

    @staticmethod
    def _clean_label(label: str, kind: str) -> str:
        lab = re.sub(r"[\x00-\x1f\x7f]", "", str(label or "")).strip()[:MAX_LABEL]
        return lab or f"{DISPLAY_NAMES[kind]} account"

    def create_profile(self, kind: str, label: str) -> Dict[str, Any]:
        """A new, signed-out profile folder. It is not used for runs until the owner switches to it."""
        if kind not in ACCOUNT_KINDS:
            raise ValueError(f"Unknown executor {kind!r}")
        with self._locked(exclusive=True):
            state = self._read_unlocked()
            pid = f"{kind}:acc_{secrets.token_hex(6)}"
            pdir = self.user_dir / "profiles" / pid.replace(":", "_")
            home = pdir / PROFILE_SUBDIR[kind]
            for d in (self.user_dir / "profiles", pdir, home):
                d.mkdir(parents=True, exist_ok=True)
                os.chmod(d, 0o700)
            rec = {"profile_id": pid, "kind": kind, "label": self._clean_label(label, kind), "builtin": False, "managed": True,
                   "home": str(home), "profile_dir": str(pdir), "use_host_copy": False, "created_at": utc_now_iso(),
                   "status": {"sign_in": "NOT_CHECKED"}}
            state.setdefault("profiles", {})[pid] = rec
            self._event(state, "connect", kind, pid)
            self._write_unlocked(state)
            return dict(rec)

    def rename_profile(self, profile_id: str, label: str) -> Dict[str, Any]:
        with self._locked(exclusive=True):
            state = self._read_unlocked()
            profiles = self._all_profiles(state)
            rec = profiles.get(profile_id)
            if rec is None:
                raise KeyError(profile_id)
            clean = self._clean_label(label, rec["kind"])
            saved = state.setdefault("profiles", {}).setdefault(profile_id, {"profile_id": profile_id, "kind": rec["kind"], "builtin": True}
                                                                if rec.get("builtin") else dict(rec))
            if rec.get("builtin"):
                saved["label_override"] = clean
            else:
                saved["label"] = clean
            self._event(state, "rename", rec["kind"], profile_id)
            self._write_unlocked(state)
        return self.get_profile(profile_id) or {}

    def record_status(self, profile_id: str, *, status: Dict[str, Any], models: Optional[List[str]] = None,
                      quota: Optional[Dict[str, Any]] = None, quota_groups: Optional[List[Dict[str, Any]]] = None,
                      models_checked: bool = False) -> Dict[str, Any]:
        """Saves a zero-inference check result. Emails are stored masked only; nothing secret is accepted."""
        clean = {k: status.get(k) for k in ("sign_in", "identity_masked", "auth_method", "plan", "detail", "note", "checked_at", "cli_version")
                 if status.get(k) is not None}
        for k in ("detail", "note"):
            if k in clean:
                clean[k] = scrub_emails(str(clean[k]))[:300]
        clean.setdefault("checked_at", utc_now_iso())
        with self._locked(exclusive=True):
            state = self._read_unlocked()
            profiles = self._all_profiles(state)
            rec = profiles.get(profile_id)
            if rec is None:
                raise KeyError(profile_id)
            saved = state.setdefault("profiles", {}).setdefault(profile_id, {"profile_id": profile_id, "kind": rec["kind"], "builtin": True}
                                                                if rec.get("builtin") else dict(rec))
            saved["status"] = clean
            if models_checked:
                saved["models"] = list(models) if models is not None else None
                saved["quota"] = quota
                saved["quota_groups"] = quota_groups
                saved["models_checked_at"] = clean["checked_at"]
            self._write_unlocked(state)
        return self.get_profile(profile_id) or {}

    # ---------------- sign-in attempts (what is happening in the sign-in window, never what it shows) ----------------

    @property
    def sign_in_runs_dir(self) -> Path:
        return self.user_dir / "sign_in_runs"

    def sign_in_run_path(self, attempt_id: str) -> Path:
        """The small result file of one sign-in window (integration/sign_in_runner.py)."""
        if not re.fullmatch(r"[0-9a-f]{16}", str(attempt_id or "")):
            raise ValueError("bad attempt id")
        return self.sign_in_runs_dir / f"{attempt_id}.json"

    def begin_sign_in_attempt(self, profile_id: str, *, method: str = "code") -> Dict[str, Any]:
        self._ensure_dirs()
        self.sign_in_runs_dir.mkdir(exist_ok=True)
        os.chmod(self.sign_in_runs_dir, 0o700)
        for old in self.sign_in_runs_dir.iterdir():  # left only by a window that never started
            with contextlib.suppress(OSError):
                if time.time() - old.stat().st_mtime > 86400:
                    if old.is_dir() and not old.is_symlink():
                        shutil.rmtree(old)  # a sandboxed sign-in's own folders
                    else:
                        old.unlink()
        attempt = {"attempt_id": secrets.token_hex(8), "phase": "SIGNING_IN", "outcome": None, "started_at": utc_now_iso(),
                   "ended_at": None, "method": method}
        self._save_attempt(profile_id, None, attempt)
        return attempt

    def update_sign_in_attempt(self, profile_id: str, attempt_id: str, **changes: Any) -> bool:
        """False when that attempt is no longer this profile's current one (a newer one started, or it was removed)."""
        return self._save_attempt(profile_id, attempt_id, {k: changes[k] for k in ("phase", "outcome", "ended_at", "tries", "saved", "retry_until")
                                                             if k in changes})

    def note_sign_in_result(self, kind: str, profile_id: str, *, outcome: str, reason: str, tries: int, saved: bool,
                            method: str = "code") -> None:
        """Keeps how a sign-in ended (single words and a count) after its profile is gone, so a problem can be looked into."""
        with self._locked(exclusive=True):
            state = self._read_unlocked()
            self._event(state, "sign_in", kind, profile_id, outcome=outcome, reason=reason, tries=tries, saved=saved, method=method)
            self._write_unlocked(state)

    def clear_sign_in_attempt(self, profile_id: str, attempt_id: Optional[str] = None) -> None:
        with contextlib.suppress(KeyError):
            self._save_attempt(profile_id, attempt_id, None)

    def _save_attempt(self, profile_id: str, expected_id: Optional[str], changes: Optional[Dict[str, Any]]) -> bool:
        with self._locked(exclusive=True):
            state = self._read_unlocked()
            rec = self._all_profiles(state).get(profile_id)
            if rec is None:
                raise KeyError(profile_id)
            saved = state.setdefault("profiles", {}).setdefault(profile_id, {"profile_id": profile_id, "kind": rec["kind"], "builtin": True}
                                                                if rec.get("builtin") else dict(rec))
            current = saved.get("sign_in_attempt") or {}
            if expected_id is not None and current.get("attempt_id") != expected_id:
                return False
            if changes is None:
                saved.pop("sign_in_attempt", None)
            else:
                saved["sign_in_attempt"] = {**current, **changes}
            self._write_unlocked(state)
            return True

    def activate(self, profile_id: str, *, ensure_no_active_execution: Callable[[], None]) -> ActiveAccount:
        """Owner switch. Refused while any execution is active (the callback raises AccountChangeRefused). The change
        lease is held from before that check until the switch is saved, so no work can start in between."""
        with self.change_lease(), self.profile_lease(profile_id), self._locked(exclusive=True):
            ensure_no_active_execution()
            state = self._read_unlocked()
            profiles = self._all_profiles(state)
            rec = profiles.get(profile_id)
            if rec is None:
                raise KeyError(profile_id)
            kind = rec["kind"]
            if self._active_id(state, kind, profiles) == profile_id:
                raise AccountChangeRefused(f"This {DISPLAY_NAMES[kind]} account is already in use.")
            state.setdefault("active", {})[kind] = profile_id
            state.setdefault("generation", {})[kind] = int((state.get("generation") or {}).get(kind) or 0) + 1
            state.setdefault("activated_at", {})[kind] = utc_now_iso()
            self._event(state, "switch", kind, profile_id)
            self._write_unlocked(state)
        acc = self.resolve_active(kind)
        assert acc is not None
        return acc

    def remove(self, profile_id: str, *, ensure_no_active_execution: Callable[[], None],
               held: bool = False) -> Dict[str, Any]:
        """Forgets a profile after the caller has run the CLI's official sign-out in it. A Deciplain-created folder is
        deleted (with the CLI's local sign-in files); this computer's own sign-in is never touched. `held`: the caller
        already holds removal_lease() (it ran the sign-out under it)."""
        if not held:
            with self.removal_lease(profile_id):
                return self.remove(profile_id, ensure_no_active_execution=ensure_no_active_execution, held=True)
        with self._locked(exclusive=True):
            state = self._read_unlocked()
            profiles = self._all_profiles(state)
            rec = profiles.get(profile_id)
            if rec is None:
                raise KeyError(profile_id)
            kind = rec["kind"]
            if rec.get("use_host_copy"):
                raise AccountChangeRefused("This computer's own sign-in is not managed by Deciplain and cannot be disconnected here. "
                                           "Switch to another account instead.")
            was_active = self._active_id(state, kind, profiles) == profile_id
            if was_active:
                ensure_no_active_execution()
            deleted_dir = None
            target = Path(rec.get("profile_dir") or rec.get("home") or "")
            if rec.get("managed") and str(target) and self._is_inside_root(target) and not target.is_symlink() and target.exists():
                if target.resolve() in (self.root.resolve(), self.user_dir.resolve()):
                    raise AccountChangeRefused("Refusing to delete the profiles folder itself.")
                shutil.rmtree(target)
                deleted_dir = str(target)
            if rec.get("builtin"):
                removed = set(state.get("builtin_removed") or [])
                removed.add(profile_id)
                state["builtin_removed"] = sorted(removed)
            state.get("profiles", {}).pop(profile_id, None)
            if was_active:
                state.get("active", {}).pop(kind, None)
                state.setdefault("generation", {})[kind] = int((state.get("generation") or {}).get(kind) or 0) + 1
                state.setdefault("activated_at", {})[kind] = utc_now_iso()
            self._event(state, "disconnect", kind, profile_id, was_active=was_active)
            self._write_unlocked(state)
        return {"profile_id": profile_id, "kind": kind, "was_active": was_active, "deleted_dir": deleted_dir}

    @contextlib.contextmanager
    def removal_lease(self, profile_id: str) -> Iterator[None]:
        """For signing out and removing a profile. The profile lease keeps it from being switched to meanwhile; when it is
        the account in use, the change lease also keeps work from starting."""
        with self.profile_lease(profile_id):
            state = self.read_state()
            profiles = self._all_profiles(state)
            rec = profiles.get(profile_id)
            if rec is not None and self._active_id(state, rec["kind"], profiles) == profile_id:
                with self.change_lease():
                    yield
            else:
                yield

    def recent_events(self, limit: int = 20) -> List[Dict[str, Any]]:
        return list(self.read_state().get("events") or [])[-limit:][::-1]


# ---------------- official CLI commands (no secrets in any of them) ----------------


def _cli_env_prefix(kind: str, home: Path) -> List[str]:
    env = ["env"]
    for v in API_KEY_ENV_VARS:
        env += ["-u", v]
    if kind == "antigravity":
        # File-based sign-in in the profile folder: no desktop keyring (the sandbox has none either).
        env += ["-u", "DBUS_SESSION_BUS_ADDRESS", f"HOME={home}", "DBUS_SESSION_BUS_ADDRESS=unix:path=/nonexistent"]
    elif kind == "codex":
        env += [f"CODEX_HOME={home}"]
    elif kind == "claude_code":
        env += [f"CLAUDE_CONFIG_DIR={home}"]
    return env


def official_sign_in_argv(kind: str, home: Path, binary: str, *, method: str = "code") -> List[str]:
    """The CLI's own sign-in command, pointed at the profile folder. Subscription sign-in only (no API-key routes).
    `method`: "browser" is the CLI's browser sign-in with its own local callback (where SIGN_IN_METHODS offers it);
    "code" is the sign-in that shows a link and takes a pasted code, in a terminal window."""
    if method not in SIGN_IN_METHODS[kind]:
        raise ValueError(f"{kind} has no {method} sign-in")
    if kind == "antigravity":
        cmd = [binary, "login"] if method == "browser" else [binary, "login", "--no-browser"]
    elif kind == "codex":
        # Browser: Codex's default sign-in, with its own callback on 127.0.0.1:1455. Code: its device-code sign-in (beta;
        # the ChatGPT account must allow device-code sign-in).
        cmd = ([binary, "login", "-c", 'cli_auth_credentials_store="file"'] if method == "browser"
               else [binary, "login", "--device-auth", "-c", 'cli_auth_credentials_store="file"'])
    elif kind == "claude_code":
        # The same official command both ways: it opens the browser and also accepts a pasted code. "code" runs it in a
        # terminal window, so that code can be pasted.
        cmd = [binary, "auth", "login", "--claudeai"]
    else:
        raise ValueError(kind)
    return _cli_env_prefix(kind, home) + cmd


def official_sign_out_argv(kind: str, home: Path, binary: str) -> List[str]:
    if kind == "antigravity":
        cmd = [binary, "logout"]
    elif kind == "codex":
        cmd = [binary, "logout", "-c", 'cli_auth_credentials_store="file"']
    elif kind == "claude_code":
        cmd = [binary, "auth", "logout"]
    else:
        raise ValueError(kind)
    return _cli_env_prefix(kind, home) + cmd


def display_command(argv: List[str]) -> str:
    """The sign-in command as the owner would type it (API-key unsets left out for readability)."""
    import shlex

    out: List[str] = []
    skip = False
    for a in argv:
        if skip:
            skip = False
            if a in API_KEY_ENV_VARS:
                continue
            out += ["-u", a]
            continue
        if a == "-u":
            skip = True
            continue
        out.append(a)
    return " ".join(shlex.quote(a) for a in out)


# The file each CLI saves a sign-in to inside its profile folder. Only its size and time are looked at (a glob, because the
# name has changed between versions), to notice a CLI that saved the sign-in but does not end by itself.
SAVED_SIGN_IN_GLOBS = {
    "codex": ("auth.json",),
    "claude_code": (".credentials.json",),
    "antigravity": (".gemini/antigravity-cli/antigravity-oauth-token*",),
}
# Where each CLI exchanges the owner's code for a sign-in; looked up before another try (integration/sign_in_runner.py).
SIGN_IN_HOSTS = {"codex": "auth.openai.com", "claude_code": "platform.claude.com", "antigravity": "oauth2.googleapis.com"}
SIGN_IN_PROVIDERS = {"codex": "OpenAI", "claude_code": "Anthropic", "antigravity": "Google"}
# How each CLI can be signed in to from Deciplain, the usual way first. "browser": no terminal, the page opens in the owner's
# browser and the CLI hears back on its own local callback. "code": a terminal window with the CLI's link-and-code sign-in.
SIGN_IN_METHODS = {"codex": ("browser", "code"), "claude_code": ("browser", "code"), "antigravity": ("browser", "code")}
# Browser sign-in: the only hosts whose pages Deciplain opens for the CLI (integration/sign_in_runner.py, BrowserBridge).
BROWSER_SIGN_IN_HOSTS = {"antigravity": ("accounts.google.com",), "codex": ("auth.openai.com",),
                         "claude_code": ("claude.com", "claude.ai")}
# How each CLI's browser sign-in differs (measured 17 Dec 2026 with codex 0.166.0 and claude 2.1.337):
#   browser_var: the CLI opens the browser itself and honours BROWSER (Codex runs the desktop's default browser directly);
#   paste_prompt_ok: the CLI always offers a pasted code as well (Claude Code), which is not a sign that the browser failed;
#   callback_port: the CLI's fixed callback port (Codex): a new sign-in there cancels the one already waiting.
BROWSER_SIGN_IN_TRAITS: Dict[str, Dict[str, Any]] = {
    "antigravity": {},
    "codex": {"browser_var": True, "callback_port": 1455},
    "claude_code": {"browser_var": True, "paste_prompt_ok": True},
}
SIGN_IN_TIMEOUT_SECONDS = 16 * 60.0  # Codex's one-time code lasts 15 minutes; its own message should come first


def sign_in_runner_argv(inner: List[str], *, kind: str, home: Path, run_path: Path, lock_path: Path,
                        timeout: float = SIGN_IN_TIMEOUT_SECONDS, method: str = "code", opener: Optional[str] = None) -> List[str]:
    """Runs `inner` under integration/sign_in_runner.py: it holds `lock_path` until the sign-in ends, then the window
    closes and `run_path` says how it ended. A browser sign-in runs without a window and opens the CLI's page in the
    owner's browser (`opener`, default xdg-open)."""
    runner = Path(__file__).resolve().parent / "sign_in_runner.py"
    argv = [sys.executable or "python3", "-I", str(runner), "--run", str(run_path), "--lock", str(lock_path), "--timeout", str(timeout),
            "--host", SIGN_IN_HOSTS[kind], "--provider", SIGN_IN_PROVIDERS[kind]]
    if method == "browser":
        argv.append("--headless")
        for host in BROWSER_SIGN_IN_HOSTS[kind]:
            argv += ["--browser-host", host]
        if opener:
            argv += ["--opener", opener]
        traits = BROWSER_SIGN_IN_TRAITS[kind]
        if traits.get("browser_var"):
            argv.append("--browser-var")
        if traits.get("paste_prompt_ok"):
            argv.append("--paste-prompt-ok")
        if traits.get("callback_port"):
            argv += ["--callback-port", str(int(traits["callback_port"]))]
    for pattern in SAVED_SIGN_IN_GLOBS[kind]:
        argv += ["--saved", str(Path(glob.escape(str(home))) / pattern)]
    return [*argv, "--", *inner]


def terminal_argv(inner: List[str], title: str) -> Optional[List[str]]:
    """A terminal window on the owner's desktop that runs `inner` and closes when it ends."""
    return _platform_terminal_argv(inner, title)
