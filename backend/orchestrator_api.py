"""FastAPI REST & SSE Router for the Local Luna/Sol Orchestrator (Phase 4B — Gap 2B).

Extends the existing local backend with conversational orchestration, durable SSE
streaming & Last-Event-ID recovery, revision/hash-bound approvals, multi-turn global
human rejection holds, and read-only governance/routing/liability/freeze inspection.

Security & governance invariants:
  - Strict loopback + Host + Origin + HttpOnly SameSite=Strict session + CSRF checks.
  - Browser session alone NEVER satisfies `OperatorAuthProof`.
  - ZERO browser live-grant issuance endpoints (grant inspection is strictly read-only).
  - Live conversational dispatch is disabled by default (`LIVE_CONVERSATION_DISABLED`).
  - Central ANSI stripping and secret redaction on every REST response and SSE frame.
  - Strictly preserves `paid_benchmark_dispatch_allowed=false` and frozen model routing.
"""

from __future__ import annotations

import asyncio
import difflib
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import threading
import time
from typing import Any, AsyncIterator, Callable, Dict, List, Optional, Tuple
import uuid

from fastapi import APIRouter, HTTPException, Query, Request, Response
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, ConfigDict, Field

from backend.kde_keyring import (
    FreedesktopSecretServiceKeyring,
    KeyringUnavailableError,
    resolve_floodgate_api_key,
)
from backend.orchestrator_security import (
    ExplicitProjectRegistry,
    NativeFolderPickStore,
    OwnerSessionManager,
    OwnerSessionRecord,
    RegisteredProjectEntry,
    StreamingSecretRedactor,
    _assert_not_protected_state_location,
    is_canonical_system_repo_path,
    sanitize_api_payload,
    sanitize_text_for_api,
)
from backend.trusted_device_store import TrustedDeviceStore, state_root_sha256
from backend.worker_supervisor import set_project_worker_run_state, start_project_worker
from backend.worker_supervisor import (
    BACKGROUND_EXECUTION_ACTIONS,
    policy_authorizes_background_execution,
    set_project_worker_run_state,
    start_project_worker,
)
from integration.conversation_titles import annotate_display_titles
from integration.freeze_selection import verify_freeze_manifest
from integration.runtime_config import OperationalConfig, load_operational_config
from integration.frozen_config import (
    FrozenSystemConfig,
    PaidDispatchBlockedError,
    get_frozen_paid_dispatch_policy,
    load_frozen_system_config,
)
from integration.live_floodgate_transport import (
    ERROR_CATEGORY_CREDENTIALS,
    ERROR_CATEGORY_LOCAL_AUTH,
    FloodgateTransportError,
    LiveFloodgateWorkflowTransport,
    build_transport_diagnostics,
)
from integration.live_project_auth import (
    LiveAuthorizationError,
    TrustedLocalOperatorBoundary,
    compute_workspace_contract_sha256,
    create_signed_project_execution_policy,
    derive_role_action_scopes,
    ensure_owner_standing_project_policy,
    sync_grants_from_active_project_policy,
)
from integration.local_execution_service import (
    inspect_local_service_status,
    inspect_service_lock,
    notify_local_service_wakeup,
)
from integration.notion_integration import (
    NotionApiClient,
    NotionIntegrationError,
    NotionProjectSync,
    NotionStateStore,
    resolve_notion_token,
)
from integration.notion_sources import (
    connect_approved_project,
    discover_projects,
    find_other_project_using,
    load_notion_sources,
    review_notion_project,
)
from integration.project_approval import (
    APPROVE_ACTION,
    DECISION_PROVENANCES,
    ProjectApprovalError,
    ProjectApprovalStore,
    end_execution_permission,
    prepare_execution_permission,
    admit_brief_task,
)
from integration.project_store import (
    HOLD_REQUESTED,
    ApprovalLockBusyError,
    ProjectStateStore,
    is_clarification_gate_type,
    register_project_event_listener,
    unregister_project_event_listener,
    utc_now_iso,
)
from storage.db import BenchmarkDB
from integration.work_backlog import WorkBacklog, chat_work_intake_enabled
from integration.project_verifier import (
    ProjectVerificationContract,
    _FILE_BLOCK_RE,
    _validate_command_argv,
    resolve_contained_workspace_path,
)
from integration.workflow_engine import (
    LunaSolWorkflowEngine,
    WorkflowModelTransport,
    WorkflowTransportResponse,
    redact_incident_text,
)
from integration.role_names import ARCHITECT
from backend.platform_support.secrets import default_keyring, keyring_display_name
from backend.platform_support import LINUX, host_platform
from backend.platform_support import desktop as platform_desktop


class _DisabledOfflineTransport:
    """Fail-closed default transport that NEVER dispatches to any network or model."""

    def invoke(self, **kwargs: Any) -> WorkflowTransportResponse:
        raise RuntimeError(
            "OFFLINE_TRANSPORT_DISABLED: orchestrator runtime has no live model transport enabled."
        )


def _invoke_kde_kdialog_folder_picker() -> Optional[str]:
    """Shows the desktop's own folder dialog out-of-band on the local desktop and returns the chosen folder."""
    # The folder always comes from the desktop's own dialog, never from a path typed into the web page: KDE's kdialog,
    # else GNOME's zenity, else the freedesktop portal's dialog (same out-of-band guarantee). Without any of them the
    # folder can still be registered from a terminal (operator_cli project register).
    start_dir = str(Path.home())
    title = "Open Project Folder (Read-Only) — Deciplain"
    if host_platform() != LINUX:  # Windows, macOS: the system's own folder dialog, same out-of-band guarantee
        return platform_desktop.pick_folder(title=title, start_dir=start_dir, timeout_seconds=120.0)
    kdialog_bin = shutil.which("kdialog")
    zenity_bin = None if kdialog_bin else shutil.which("zenity")
    has_display = bool(os.environ.get("WAYLAND_DISPLAY") or os.environ.get("DISPLAY"))
    if not kdialog_bin and not zenity_bin:
        from backend.desktop_portal import PortalUnavailable, pick_folder_via_portal

        cause: Optional[BaseException] = None
        if has_display:
            try:
                return pick_folder_via_portal(title=title, start_dir=start_dir, timeout_seconds=120.0)
            except PortalUnavailable as exc:
                cause = exc
        raise RuntimeError(
            "NATIVE_FOLDER_PICKER_UNAVAILABLE: choosing a project folder needs the desktop's folder dialog: "
            "install kdialog (KDE) or zenity (GNOME and others), or use a desktop with xdg-desktop-portal. "
            "From a terminal: python3 -m integration.operator_cli project register --workspace <folder> ..."
        ) from cause
    if not has_display:
        raise RuntimeError("NATIVE_FOLDER_PICKER_UNAVAILABLE: no active local desktop display session detected.")
    argv = ([kdialog_bin, "--getexistingdirectory", start_dir, "--title", title] if kdialog_bin
            else [zenity_bin, "--file-selection", "--directory", f"--filename={start_dir}/", f"--title={title}"])
    try:
        proc = subprocess.run(
            argv,
            capture_output=True,
            text=True,
            timeout=120.0,
            check=False,
        )
    except subprocess.TimeoutExpired as exc:
        raise RuntimeError("NATIVE_FOLDER_PICKER_TIMEOUT: desktop folder picker timed out after 120s.") from exc
    if proc.returncode != 0:
        return None
    picked = (proc.stdout or "").strip()
    return picked or None


_BACKEND_FINGERPRINT_FILES = (
    "backend/app.py",
    "backend/orchestrator_api.py",
    "backend/orchestrator_server.py",
    "backend/orchestrator_security.py",
    "integration/workflow_engine.py",
    "integration/project_store.py",
    "integration/live_floodgate_transport.py",
    "integration/conversation_context.py",
    "client/floodgate.py",
)


def _work_item_task_prerequisites(store: Any, project_id: str) -> Dict[str, List[str]]:
    """Task id -> task ids it waits for because its Notion task depends on another Notion task. Each Notion task is
    planned as its own work item, and the backlog plans an item only after the items it depends on are verified, so
    these dependencies live on the work items, not in the planned task's own dependency list. Display only."""
    try:
        items = WorkBacklog(store).list(project_id)
    except Exception:
        return {}  # a store from before the backlog existed
    tasks_by_ref = {str(i.get("source_ref") or ""): list(i.get("task_ids") or []) for i in items}
    out: Dict[str, List[str]] = {}
    for i in items:
        before = sorted({t for ref in (i.get("depends_on_refs") or []) for t in tasks_by_ref.get(str(ref), [])})
        if before:
            for tid in i.get("task_ids") or []:
                out[str(tid)] = before
    return out


_FINGERPRINT_PACKAGES = ("backend", "integration", "client")
_FINGERPRINT_EXTRA = ("VERSION", "config.py", "models.py", "registry.py")


def compute_backend_code_fingerprint(repo_root: Optional[Path] = None) -> str:
    """Computes a deterministic non-secret SHA-256 fingerprint of the application's Python code on disk.

    Allows `orchestrator_launcher` to detect when a background `--daemon-mode` server was started
    from older code than what is currently installed on disk (an update replaced the application while it ran) and
    cleanly restart the UI daemon without touching autonomous `LocalExecutionService` workers. It covers every module
    of the application packages plus VERSION, so an update of any module restarts it; a server that kept running old
    code while new modules are imported later would otherwise mix two versions.
    """
    base = (repo_root or Path(__file__).resolve().parent.parent).resolve()
    rels = list(_BACKEND_FINGERPRINT_FILES)
    for pkg in _FINGERPRINT_PACKAGES:
        root = base / pkg
        if root.is_dir():
            rels += sorted(p.relative_to(base).as_posix() for p in root.rglob("*.py") if "__pycache__" not in p.parts)
    rels += list(_FINGERPRINT_EXTRA)
    h = hashlib.sha256()
    for rel in dict.fromkeys(rels):
        p = base / rel
        h.update(rel.encode("utf-8"))
        h.update(b"\0")
        try:
            h.update(p.read_bytes())
        except OSError:
            h.update(b"<missing>")
        h.update(b"\0")
    return h.hexdigest()[:24]


class ActiveGenerationHandle:
    """Thread-safe cancellation controller for a single in-flight conversation generation.

    Scoped strictly to one `(project_id, conversation_id, stream_id, generation_id)`.
    Cancelling this handle closes the active conversation transport request without ever
    pausing, stopping, revoking, or interrupting unrelated autonomous background workers.
    """

    def __init__(
        self,
        *,
        generation_id: str,
        project_id: str,
        conversation_id: str,
        stream_id: str,
        message_id: str,
    ) -> None:
        self.generation_id = generation_id
        self.project_id = project_id
        self.conversation_id = conversation_id
        self.stream_id = stream_id
        self.message_id = message_id
        self.cancel_event = threading.Event()
        self.created_mono = time.monotonic()
        self._lock = threading.Lock()
        self._hooks: List[Callable[[], None]] = []
        self._cancelled_reason: Optional[str] = None
        self._finished = False

    def register_hook(self, cb: Callable[[], None]) -> None:
        invoke_now = False
        with self._lock:
            if self.cancel_event.is_set():
                invoke_now = True
            else:
                self._hooks.append(cb)
        if invoke_now:
            try:
                cb()
            except Exception:
                pass

    def mark_finished(self) -> None:
        with self._lock:
            self._finished = True
            self._hooks.clear()

    def is_finished(self) -> bool:
        with self._lock:
            return self._finished

    def cancel(self, reason: str = "owner_stopped_generation") -> Dict[str, Any]:
        with self._lock:
            already = self.cancel_event.is_set()
            was_finished = self._finished
            self._cancelled_reason = self._cancelled_reason or reason
            self.cancel_event.set()
            hooks = list(self._hooks)
            self._hooks.clear()
        invoked = 0
        for cb in hooks:
            try:
                cb()
                invoked += 1
            except Exception:
                pass
        return {
            "generation_id": self.generation_id,
            "stream_id": self.stream_id,
            "already_cancelled": already,
            "was_finished": was_finished,
            "hooks_invoked": invoked,
        }


class OrchestratorRuntime:
    """Container for isolated orchestrator state root, security manager, registry, and frozen config."""

    def __init__(
        self,
        *,
        state_root: str | Path,
        session_manager: Optional[OwnerSessionManager] = None,
        operator_boundary: Optional[TrustedLocalOperatorBoundary] = None,
        frozen_config: Optional[FrozenSystemConfig] = None,
        live_conversation_enabled: bool = False,
        allow_synthetic_offline_transport: bool = False,
        transport_factory: Optional[Callable[[RegisteredProjectEntry, ProjectStateStore], WorkflowModelTransport]] = None,
        preflight_evidence_path: Optional[str | Path] = None,
        preflight_max_age_seconds: float = 3600.0,
        clock_fn: Callable[[], float] = time.time,
        allow_testclient: bool = False,
        owner_actor: str = "local_owner",
        native_folder_picker: Optional[Callable[[], Optional[str]]] = None,
        keyring: Optional[Any] = None,
        worker_spawner: Optional[Callable[[Any, Path], int]] = None,
        auto_preflight_enabled: bool = True,
        floodgate_base_url: str = "https://api.floodgate.dev/v1",
        preflight_refresh_fn: Optional[Callable[..., Dict[str, Any]]] = None,
        notion_transport: Optional[Any] = None,
        executor_profiles_root: Optional[str | Path] = None,
        account_terminal_launcher: Optional[Callable[[List[str]], int]] = None,
        account_controller_factory: Optional[Callable[[Any], Any]] = None,
        account_browser_opener: Optional[str] = None,
    ) -> None:
        self.notion_transport = notion_transport  # offline tests only; None = the real Notion API
        # Connected Accounts (backend/account_service.py). None = the real profiles folder / terminal / controller.
        self.executor_profiles_root = Path(executor_profiles_root).expanduser() if executor_profiles_root is not None else None
        self.account_terminal_launcher = account_terminal_launcher
        self.account_controller_factory = account_controller_factory
        self.account_browser_opener = account_browser_opener  # None: the desktop's xdg-open (offline previews pass a stand-in)
        raw_root = Path(state_root).expanduser()
        _assert_not_protected_state_location(raw_root)
        self.state_root = raw_root.resolve()
        self.server_instance_id = f"srv_{secrets.token_hex(12)}"
        self.backend_code_fingerprint = compute_backend_code_fingerprint()
        self.state_root_hash = state_root_sha256(self.state_root)
        self.registry = ExplicitProjectRegistry(self.state_root)
        self.device_store = TrustedDeviceStore(self.state_root, clock_fn=clock_fn)
        self.folder_picks = NativeFolderPickStore(state_root=self.state_root, clock_fn=clock_fn)
        self.native_folder_picker = native_folder_picker or _invoke_kde_kdialog_folder_picker
        self.keyring = keyring if keyring is not None else default_keyring()
        self.worker_spawner = worker_spawner
        self.auto_preflight_enabled = bool(auto_preflight_enabled)
        self.floodgate_base_url = str(floodgate_base_url or "https://api.floodgate.dev/v1").rstrip("/")
        self.preflight_refresh_fn = preflight_refresh_fn
        self._last_auto_preflight_attempt_epoch: float = 0.0
        self.clock_fn = clock_fn
        if session_manager is not None:
            self.session_manager = session_manager
            if self.session_manager.device_store is None:
                self.session_manager.device_store = self.device_store
            if self.session_manager.state_root is None:
                self.session_manager.state_root = self.state_root
        else:
            self.session_manager = OwnerSessionManager(
                owner_actor=owner_actor,
                clock_fn=clock_fn,
                allow_testclient=allow_testclient,
                device_store=self.device_store,
                state_root=self.state_root,
            )
        if operator_boundary is not None:
            _assert_not_protected_state_location(operator_boundary.key_path)
            self.operator_boundary: Optional[TrustedLocalOperatorBoundary] = operator_boundary
        else:
            iso_key = self.state_root / "operator.key"
            _assert_not_protected_state_location(iso_key)
            self.operator_boundary = TrustedLocalOperatorBoundary(
                key_path=iso_key,
                clock_fn=clock_fn,
            )
        # Operational role configuration (integration/runtime_config.py), separate from the frozen benchmark
        # selection. A fresh installation starts with both roles "not configured"; nothing needs the benchmark archive.
        self.operational_config: Optional[OperationalConfig] = None
        if frozen_config is not None:
            self.frozen_config = frozen_config
        else:
            self.reload_operational_config()
        self.live_conversation_enabled = bool(live_conversation_enabled)
        # Set by the server when the private benchmark web app (model archive) is mounted.
        self.benchmark_archive_mounted = False
        self.allow_synthetic_offline_transport = bool(allow_synthetic_offline_transport)
        self.transport_factory = transport_factory
        self.preflight_evidence_path = (
            Path(preflight_evidence_path).expanduser().resolve()
            if preflight_evidence_path is not None
            else None
        )
        self.preflight_max_age_seconds = float(preflight_max_age_seconds)
        self._gen_lock = threading.Lock()
        self._active_generations_by_id: Dict[str, ActiveGenerationHandle] = {}
        self._active_generations_by_stream: Dict[str, ActiveGenerationHandle] = {}
        self._active_generations_by_conv: Dict[Tuple[str, str], ActiveGenerationHandle] = {}
        self._res_db_lock = threading.Lock()
        self._reservation_dbs: Dict[str, BenchmarkDB] = {}

    def reload_operational_config(self) -> OperationalConfig:
        """(Re)reads `<state root>/config/intelligence.json`, verifying its signature with this installation's key."""
        self.operational_config = load_operational_config(self.state_root, boundary=self.operator_boundary)
        self.frozen_config = self.operational_config.system
        return self.operational_config

    def _get_cached_reservation_db(self, db_path: Path) -> BenchmarkDB:
        key = str(db_path.resolve())
        with self._res_db_lock:
            db = self._reservation_dbs.get(key)
            if db is None:
                db = BenchmarkDB(key)
                self._reservation_dbs[key] = db
            return db

    def register_active_generation(
        self,
        *,
        project_id: str,
        conversation_id: str,
        stream_id: str,
        message_id: str,
    ) -> ActiveGenerationHandle:
        gen_id = f"gen_{uuid.uuid4().hex[:12]}"
        handle = ActiveGenerationHandle(
            generation_id=gen_id,
            project_id=project_id,
            conversation_id=conversation_id,
            stream_id=stream_id,
            message_id=message_id,
        )
        with self._gen_lock:
            self._active_generations_by_id[gen_id] = handle
            self._active_generations_by_stream[stream_id] = handle
            self._active_generations_by_conv[(project_id, conversation_id)] = handle
        return handle

    def unregister_active_generation(self, handle: ActiveGenerationHandle) -> None:
        handle.mark_finished()
        with self._gen_lock:
            self._active_generations_by_id.pop(handle.generation_id, None)
            self._active_generations_by_stream.pop(handle.stream_id, None)
            conv_key = (handle.project_id, handle.conversation_id)
            if self._active_generations_by_conv.get(conv_key) is handle:
                self._active_generations_by_conv.pop(conv_key, None)

    def cancel_active_generation(
        self,
        *,
        project_id: str,
        conversation_id: Optional[str] = None,
        stream_id: Optional[str] = None,
        generation_id: Optional[str] = None,
        reason: str = "owner_stopped_generation",
    ) -> Optional[Dict[str, Any]]:
        handle: Optional[ActiveGenerationHandle] = None
        with self._gen_lock:
            if generation_id:
                cand = self._active_generations_by_id.get(generation_id)
                if cand is not None and cand.project_id == project_id:
                    handle = cand
            if handle is None and stream_id:
                cand = self._active_generations_by_stream.get(stream_id)
                if cand is not None and cand.project_id == project_id:
                    handle = cand
            if handle is None and conversation_id:
                cand = self._active_generations_by_conv.get((project_id, conversation_id))
                if cand is not None:
                    handle = cand
        if handle is None:
            return None
        return handle.cancel(reason=reason)

    def build_engine(
        self,
        entry: RegisteredProjectEntry,
        store: ProjectStateStore,
    ) -> LunaSolWorkflowEngine:
        transport: WorkflowModelTransport
        if self.transport_factory is not None:
            transport = self.transport_factory(entry, store)
        else:
            transport = _DisabledOfflineTransport()
        return LunaSolWorkflowEngine(
            config=self.frozen_config,
            store=store,
            transport=transport,
            clock_fn=self.clock_fn,
            replay_only=not self.live_conversation_enabled,
            allow_authorized_live_project_dispatch=self.live_conversation_enabled,
            operator_boundary=self.operator_boundary,
            require_trusted_operator_proof=True,
        )

    def _ensure_fresh_preflight_once(
        self,
        *,
        api_key: str,
        target_path: Path,
        target_model_id: Optional[str] = None,
    ) -> Path:
        """Runs at most ONE bounded read-only preflight refresh when evidence is missing, stale, or cached-negative."""
        from integration.live_floodgate_transport import (
            fetch_and_verify_live_floodgate_preflight,
            load_and_verify_preflight_evidence,
        )

        assert self.operator_boundary is not None
        cached_negative = False
        if target_path.is_file():
            try:
                doc = load_and_verify_preflight_evidence(
                    target_path,
                    operator_boundary=self.operator_boundary,
                    clock_fn=self.clock_fn,
                    max_age_seconds=self.preflight_max_age_seconds,
                )
                if target_model_id:
                    m_info = (doc.get("verified_models") or {}).get(target_model_id)
                    if m_info and m_info.get("native_available") is True:
                        self.preflight_evidence_path = target_path
                        return target_path
                    cached_negative = True
                else:
                    self.preflight_evidence_path = target_path
                    return target_path
            except Exception:
                pass

        if not self.auto_preflight_enabled:
            raise PaidDispatchBlockedError(
                "PREFLIGHT_STALE_OR_MISSING: fresh signed FloodGate preflight evidence is required before live dispatch."
            )
        now = float(self.clock_fn())
        cooldown = 10.0 if cached_negative else 60.0
        if self._last_auto_preflight_attempt_epoch > 0.0 and (now - self._last_auto_preflight_attempt_epoch) < cooldown:
            raise PaidDispatchBlockedError(
                "PREFLIGHT_COOLDOWN_ACTIVE: previous read-only preflight check ran recently; waiting before retry."
            )
        self._last_auto_preflight_attempt_epoch = now
        self.operator_boundary.ensure_key_initialized()
        refresh_fn = self.preflight_refresh_fn or fetch_and_verify_live_floodgate_preflight
        refresh_fn(
            api_key=api_key,
            frozen_config=self.frozen_config,
            operator_boundary=self.operator_boundary,
            output_path=target_path,
            base_url=self.floodgate_base_url,
            clock_fn=self.clock_fn,
        )
        self.preflight_evidence_path = target_path
        return target_path

    def _build_live_floodgate_transport(
        self,
        entry: RegisteredProjectEntry,
        store: ProjectStateStore,
        *,
        api_key: str,
        base_url: Optional[str] = None,
    ) -> LiveFloodgateWorkflowTransport:
        """Builds a real LiveFloodgateWorkflowTransport with automatic stale/negative preflight validation."""
        assert self.operator_boundary is not None
        pre_target = self.preflight_evidence_path or (self.state_root / "preflight_evidence.json")
        res_db_path = entry.db_path.parent / "live_reservations.db"
        return LiveFloodgateWorkflowTransport(
            project_id=entry.project_id,
            workspace_dir=entry.workspace_path,
            frozen_config=self.frozen_config,
            project_store=store,
            reservation_db_path=res_db_path,
            reservation_db=self._get_cached_reservation_db(res_db_path),
            operator_boundary=self.operator_boundary,
            api_key=api_key,
            base_url=(base_url or self.floodgate_base_url).rstrip("/"),
            preflight_evidence_path=pre_target,
            require_fresh_preflight=True,
            preflight_max_age_seconds=self.preflight_max_age_seconds,
            auto_refresh_preflight=self.auto_preflight_enabled,
            preflight_refresh_fn=self.preflight_refresh_fn,
            clock_fn=self.clock_fn,
        )

    @staticmethod
    def _raise_no_model_configured(action_label: str) -> None:
        diag = build_transport_diagnostics(
            error_category=ERROR_CATEGORY_CREDENTIALS, failure_origin="no_model_configured",
            summary="No model is connected yet. Connect one in Settings > AI providers; nothing was sent.",
            http_request_attempted=False, validation_request_attempted=False,
            inference_request_dispatched=False, provider_response_received=False)
        raise FloodgateTransportError(
            f"NO_MODEL_CONFIGURED: connect a model in Settings > AI providers before starting {action_label}.",
            transport_diagnostics=diag)

    def _build_live_transport(self, entry: RegisteredProjectEntry, store: ProjectStateStore, *, action_label: str) -> Any:
        """The live transport for this installation's role configuration.

        Only the original FloodGate route configured (or no operational configuration): exactly the earlier FloodGate
        transport. Otherwise each request goes to the provider its route is bound to (integration/provider_transport.py);
        keys are read per provider, only when that provider is used.
        """
        op = self.operational_config
        if op is not None and not op.any_role_configured():
            # A new installation: no role has a model yet, so there is no provider (FloodGate or other) to ask for a key.
            OrchestratorRuntime._raise_no_model_configured(action_label)
        if op is None or op.uses_only_floodgate():
            api_key = self._resolve_live_credentials_or_raise(action_label=action_label)
            return self._build_live_floodgate_transport(entry, store, api_key=api_key)
        from integration.provider_transport import ProviderWorkflowTransport, RoleRoutedTransport
        from integration.runtime_config import binding_for_profile, resolve_profile_credential

        def provider_factory(profile: Dict[str, Any]) -> Any:
            return ProviderWorkflowTransport(
                project_id=entry.project_id, workspace_dir=entry.workspace_path, frozen_config=self.frozen_config,
                operational=op, project_store=store, operator_boundary=self.operator_boundary,
                credential_state_root=self.state_root, keyring=self.keyring, clock_fn=self.clock_fn)

        def floodgate_factory(profile: Dict[str, Any]) -> Any:
            if binding_for_profile(profile) is None:
                api_key = self._resolve_live_credentials_or_raise(action_label=action_label)
                return self._build_live_floodgate_transport(entry, store, api_key=api_key)
            key, status = resolve_profile_credential(profile, state_root=self.state_root, keyring=self.keyring)
            if not key:
                diag = build_transport_diagnostics(
                    error_category=ERROR_CATEGORY_CREDENTIALS, failure_origin="missing_credentials",
                    summary=f"No usable key for {profile['label']} ({status}); nothing was sent.",
                    http_request_attempted=False, validation_request_attempted=False,
                    inference_request_dispatched=False, provider_response_received=False)
                raise FloodgateTransportError(f"PROVIDER_KEY_NOT_CONFIGURED: {profile['label']} ({status}).",
                                              transport_diagnostics=diag)
            return self._build_live_floodgate_transport(entry, store, api_key=key, base_url=profile["base_url"])

        return RoleRoutedTransport(operational=op, provider_factory=provider_factory,
                                   floodgate_factory=floodgate_factory)

    def live_credential_readiness(self) -> Tuple[bool, str]:
        """Whether every role's provider has the key it needs (keys are read, never returned). (ready, reason code)."""
        op = self.operational_config

        def floodgate_ready() -> Tuple[bool, str]:
            val, src = resolve_floodgate_api_key(state_root=self.state_root, keyring=self.keyring, allow_env_fallback=True)
            if val:
                return True, "ok"
            return False, "KEYRING_UNAVAILABLE" if src == "keyring_unavailable" else "FLOODGATE_KEY_NOT_CONFIGURED"

        if op is not None and not op.any_role_configured():
            return False, "NO_MODEL_CONFIGURED"
        if op is None or op.uses_only_floodgate():
            return floodgate_ready()
        from integration.runtime_config import ROLES, binding_for_profile, resolve_profile_credential

        for role in ROLES:
            chain = self.frozen_config.get_role(role).enabled_route_chain()
            if not chain:
                continue
            prof = op.profile_for_binding(chain[0].provider_binding)
            if prof is None:
                return False, "PROVIDER_BINDING_UNKNOWN"
            if binding_for_profile(prof) is None:
                ok, why = floodgate_ready()
                if not ok:
                    return ok, why
                continue
            key, status = resolve_profile_credential(prof, state_root=self.state_root, keyring=self.keyring)
            if key or status == "not_required":
                continue
            if status == "keyring_unavailable":
                return False, "KEYRING_UNAVAILABLE"
            if status == "endpoint_changed":
                return False, "PROVIDER_KEY_NOT_CONFIRMED_FOR_ADDRESS"
            if prof["credential"]["required"]:
                return False, "PROVIDER_KEY_NOT_CONFIGURED"
        return True, "ok"

    def _resolve_live_credentials_or_raise(self, *, action_label: str) -> str:
        """Retrieves FloodGate API key from KDE Wallet or env; fails honestly with zero HTTP requests if unavailable."""
        api_key, cred_src = resolve_floodgate_api_key(
            state_root=self.state_root,
            keyring=self.keyring,
            allow_env_fallback=True,
        )
        if api_key:
            return api_key
        sol_model = self.frozen_config.sol.primary
        if cred_src == "keyring_unavailable":
            diag = build_transport_diagnostics(
                error_category=ERROR_CATEGORY_CREDENTIALS,
                failure_origin="keyring_unavailable",
                summary=(
                    f"KDE Wallet is locked or inaccessible; could not retrieve FloodGate API key for {action_label}. "
                    "Unlock KDE Wallet and try again (no HTTP request was attempted)."
                ),
                model_id=sol_model.model_id,
                endpoint=sol_model.endpoint,
                http_request_attempted=False,
                validation_request_attempted=False,
                inference_request_dispatched=False,
                provider_response_received=False,
            )
            raise FloodgateTransportError(
                "KEYRING_UNAVAILABLE: KDE Wallet is locked or inaccessible; unlock KDE Wallet so Deciplain can "
                "retrieve your saved FloodGate API key.",
                transport_diagnostics=diag,
            )
        diag = build_transport_diagnostics(
            error_category=ERROR_CATEGORY_CREDENTIALS,
            failure_origin="missing_credentials",
            summary=(
                f"No FloodGate API key is configured in KDE Wallet or environment for {action_label}. "
                "Save your FloodGate API key in Project Controls -> Advanced (no HTTP request was attempted)."
            ),
            model_id=sol_model.model_id,
            endpoint=sol_model.endpoint,
            http_request_attempted=False,
            validation_request_attempted=False,
            inference_request_dispatched=False,
            provider_response_received=False,
        )
        raise FloodgateTransportError(
            "FLOODGATE_KEY_NOT_CONFIGURED: save your FloodGate API key in KDE Wallet (Project Controls -> Advanced) "
            f"before starting {action_label}.",
            transport_diagnostics=diag,
        )

    def build_conversation_engine_for_project(
        self,
        entry: RegisteredProjectEntry,
        store: ProjectStateStore,
        *,
        owner_actor: Optional[str] = None,
    ) -> tuple[LunaSolWorkflowEngine, bool]:
        """Resolves either default offline/revoked engine or standing owner-authorized live conversation engine."""
        op = self.operational_config
        if (op is not None and not op.any_role_configured()
                and not (self.allow_synthetic_offline_transport and self.transport_factory is not None)):
            # No role has a model yet: say so before any permission is derived (its model routes would be empty).
            OrchestratorRuntime._raise_no_model_configured("a conversation")
        if self.live_conversation_enabled:
            if self.operator_boundary is not None:
                if owner_actor:
                    ensure_owner_standing_project_policy(
                        store=store,
                        boundary=self.operator_boundary,
                        frozen_config=self.frozen_config,
                        project_id=entry.project_id,
                        workspace_dir=entry.workspace_path,
                        owner_actor=owner_actor,
                        read_only_workspace=entry.read_only_workspace,
                        now_epoch=float(self.clock_fn()),
                    )
                if store.get_active_project_execution_policy(entry.project_id):
                    sync_grants_from_active_project_policy(
                        store=store,
                        boundary=self.operator_boundary,
                        frozen_config=self.frozen_config,
                        project_id=entry.project_id,
                        workspace_dir=entry.workspace_path,
                        now_epoch=float(self.clock_fn()),
                    )
            return self.build_engine(entry, store), True

        pol = store.get_active_project_execution_policy(entry.project_id)

        # Preserve explicit offline synthetic test harnesses when no active live policy exists
        if pol is None and self.allow_synthetic_offline_transport and self.transport_factory is not None:
            return self.build_engine(entry, store), False

        # Respect explicit owner REVOKED / PAUSED controls; seamlessly transition missing or obsolete EXPIRED budget policies
        if pol is None:
            latest = store.get_latest_project_execution_policy(entry.project_id)
            latest_status = str((latest or {}).get("status") or "").upper()
            if latest_status in ("REVOKED", "PAUSED"):
                return self.build_engine(entry, store), False
            if owner_actor and self.operator_boundary is not None:
                ensure_owner_standing_project_policy(
                    store=store,
                    boundary=self.operator_boundary,
                    frozen_config=self.frozen_config,
                    project_id=entry.project_id,
                    workspace_dir=entry.workspace_path,
                    owner_actor=owner_actor,
                    read_only_workspace=entry.read_only_workspace,
                    now_epoch=float(self.clock_fn()),
                )
                pol = store.get_active_project_execution_policy(entry.project_id)

        if pol is None or "conversation" not in (pol.get("approved_actions") or ()):
            return self.build_engine(entry, store), False

        if self.operator_boundary is None:
            raise PaidDispatchBlockedError("OPERATOR_BOUNDARY_UNCONFIGURED")
        sync_res = sync_grants_from_active_project_policy(
            store=store,
            boundary=self.operator_boundary,
            frozen_config=self.frozen_config,
            project_id=entry.project_id,
            workspace_dir=entry.workspace_path,
            now_epoch=float(self.clock_fn()),
        )
        if not sync_res.get("synced"):
            raise PaidDispatchBlockedError(
                f"PROJECT_POLICY_NOT_ELIGIBLE: {sync_res.get('reason') or 'policy inactive'}."
            )

        if self.transport_factory is not None:
            transport = self.transport_factory(entry, store)
            eng = LunaSolWorkflowEngine(
                config=self.frozen_config,
                store=store,
                transport=transport,
                clock_fn=self.clock_fn,
                replay_only=False,
                allow_authorized_live_project_dispatch=True,
                operator_boundary=self.operator_boundary,
                require_trusted_operator_proof=True,
            )
            return eng, True

        live_transport = self._build_live_transport(entry, store, action_label="live conversation")
        eng = LunaSolWorkflowEngine(
            config=self.frozen_config,
            store=store,
            transport=live_transport,
            clock_fn=self.clock_fn,
            replay_only=False,
            allow_authorized_live_project_dispatch=True,
            operator_boundary=self.operator_boundary,
            require_trusted_operator_proof=True,
        )
        return eng, True

    def build_policy_action_engine_for_project(
        self,
        entry: RegisteredProjectEntry,
        store: ProjectStateStore,
        *,
        required_action: str,
        owner_actor: Optional[str] = None,
    ) -> LunaSolWorkflowEngine:
        """Builds an engine for an owner-triggered policy-backed action (e.g. Sol hold replanning).

        Syncs standing nonfinancial ProjectExecutionPolicy sub-grants without budget ceremony while
        preserving explicit REVOKED/PAUSED/hold and nonfinancial action boundaries.
        """
        pol = store.get_active_project_execution_policy(entry.project_id)
        if pol is None and owner_actor and self.operator_boundary is not None:
            latest = store.get_latest_project_execution_policy(entry.project_id)
            latest_status = str((latest or {}).get("status") or "").upper()
            if latest_status not in ("REVOKED", "PAUSED"):
                ensure_owner_standing_project_policy(
                    store=store,
                    boundary=self.operator_boundary,
                    frozen_config=self.frozen_config,
                    project_id=entry.project_id,
                    workspace_dir=entry.workspace_path,
                    owner_actor=owner_actor,
                    read_only_workspace=entry.read_only_workspace,
                    now_epoch=float(self.clock_fn()),
                )
                pol = store.get_active_project_execution_policy(entry.project_id)

        if pol is not None and required_action in (pol.get("approved_actions") or ()):
            if self.operator_boundary is None:
                raise PaidDispatchBlockedError("OPERATOR_BOUNDARY_UNCONFIGURED")
            sync_res = sync_grants_from_active_project_policy(
                store=store,
                boundary=self.operator_boundary,
                frozen_config=self.frozen_config,
                project_id=entry.project_id,
                workspace_dir=entry.workspace_path,
                now_epoch=float(self.clock_fn()),
            )
            if not sync_res.get("synced"):
                raise PaidDispatchBlockedError(
                    f"PROJECT_POLICY_NOT_ELIGIBLE: {sync_res.get('reason') or 'policy inactive'}."
                )
            if self.transport_factory is not None:
                transport = self.transport_factory(entry, store)
                return LunaSolWorkflowEngine(
                    config=self.frozen_config,
                    store=store,
                    transport=transport,
                    clock_fn=self.clock_fn,
                    replay_only=False,
                    allow_authorized_live_project_dispatch=True,
                    operator_boundary=self.operator_boundary,
                    require_trusted_operator_proof=True,
                )
            live_transport = self._build_live_transport(entry, store, action_label=f"live {required_action}")
            return LunaSolWorkflowEngine(
                config=self.frozen_config,
                store=store,
                transport=live_transport,
                clock_fn=self.clock_fn,
                replay_only=False,
                allow_authorized_live_project_dispatch=True,
                operator_boundary=self.operator_boundary,
                require_trusted_operator_proof=True,
            )

        if self.allow_synthetic_offline_transport and self.transport_factory is not None:
            return self.build_engine(entry, store)
        raise PaidDispatchBlockedError(
            f"POLICY_ACTION_NOT_AUTHORIZED: active ProjectExecutionPolicy must explicitly authorize {required_action!r}."
        )

    def inspect_live_availability_honesty(self) -> Dict[str, Any]:
        """Reports honest live model availability strictly from local preflight evidence (ZERO network calls)."""
        pf_path = self.preflight_evidence_path
        if pf_path is None:
            candidate = self.state_root / "preflight_evidence.json"
            if candidate.is_file() and not candidate.is_symlink():
                pf_path = candidate
        if pf_path is None or not pf_path.exists() or pf_path.is_symlink():
            return {
                "live_availability_status": "UNKNOWN",
                "preflight_fresh": False,
                "evidence_status": "NO_AUTHORITATIVE_PREFLIGHT",
                "evidence_age_seconds": None,
                "note": "No cached FloodGate validation file yet; the next live message will validate automatically.",
            }
        try:
            doc = json.loads(pf_path.read_text(encoding="utf-8"))
        except Exception:
            return {
                "live_availability_status": "UNKNOWN",
                "preflight_fresh": False,
                "evidence_status": "UNREADABLE_PREFLIGHT_EVIDENCE",
                "evidence_age_seconds": None,
                "note": "Cached preflight file could not be parsed; live reachability is UNKNOWN until refreshed.",
            }
        gen_epoch = doc.get("fetched_at_epoch") or doc.get("generated_at_epoch") or doc.get("verified_at_epoch")
        if gen_epoch is None:
            return {
                "live_availability_status": "UNKNOWN",
                "preflight_fresh": False,
                "evidence_status": "PREFLIGHT_TIMESTAMP_MISSING",
                "evidence_age_seconds": None,
                "note": "Preflight evidence lacks epoch timestamp; live reachability is UNKNOWN.",
                "provider_balance": _provider_balance_from_preflight_doc(doc, None),
            }
        age = max(0.0, float(self.clock_fn()) - float(gen_epoch))
        balance = _provider_balance_from_preflight_doc(doc, age)
        if age > self.preflight_max_age_seconds:
            return {
                "live_availability_status": "STALE",
                "preflight_fresh": False,
                "evidence_status": "PREFLIGHT_EXPIRED",
                "evidence_age_seconds": round(age, 1),
                "note": f"Cached validation is {age:.0f}s old (> {self.preflight_max_age_seconds:.0f}s); the next live message will refresh it automatically.",
                "provider_balance": balance,
            }
        vm = doc.get("verified_models")
        if isinstance(vm, dict) and vm:
            enabled_ids = [
                m.model_id
                for m in (
                    self.frozen_config.sol.primary,
                    self.frozen_config.luna.primary,
                    self.frozen_config.luna.fallback,
                )
                if m is not None and m.enabled
            ]
            unavail = [
                mid for mid in enabled_ids if not bool((vm.get(mid) or {}).get("native_available"))
            ]
            if unavail:
                return {
                    "live_availability_status": "CACHED_NEGATIVE_REQUIRES_REFRESH",
                    "preflight_fresh": False,
                    "evidence_status": "CACHED_NEGATIVE_AVAILABILITY",
                    "evidence_age_seconds": round(age, 1),
                    "unavailable_models": unavail,
                    "note": (
                        f"Cached local validation ({age:.0f}s old) marked {', '.join(unavail)} unavailable. "
                        "The next live message will run a fresh read-only FloodGate catalog check automatically."
                    ),
                    "provider_balance": balance,
                }
        return {
            "live_availability_status": "VERIFIED_LOCAL_PREFLIGHT_FRESH",
            "preflight_fresh": True,
            "evidence_status": "FRESH_LOCAL_EVIDENCE",
            "evidence_age_seconds": round(age, 1),
            "note": "Derived strictly from cached local preflight evidence; no live probe was performed by this endpoint.",
            "provider_balance": balance,
        }


def _provider_balance_from_preflight_doc(doc: Dict[str, Any], age_seconds: Optional[float]) -> Optional[Dict[str, Any]]:
    """Read-only FloodGate account balance view taken from cached local preflight evidence.

    Display-only transparency (2026-12-07 owner decision: no local budget caps, but honest spend
    visibility). Never performs a network call and never feeds any authorization or dispatch gate.
    """
    snap = doc.get("quota_snapshot")
    if not isinstance(snap, dict):
        return None
    status = str(snap.get("status") or "UNKNOWN").upper()
    micro = snap.get("available_micro_usd")
    try:
        micro_int: Optional[int] = int(micro) if micro is not None and status == "AVAILABLE" else None
    except (TypeError, ValueError):
        micro_int = None
    return {
        "status": status if micro_int is not None else ("UNAVAILABLE" if status == "AVAILABLE" else status),
        "available_micro_usd": micro_int,
        "observed_at_utc": doc.get("fetched_at_utc"),
        "age_seconds": round(age_seconds, 1) if age_seconds is not None else None,
        "source": "LOCAL_PREFLIGHT_EVIDENCE_SNAPSHOT",
    }


_active_runtime: Optional[OrchestratorRuntime] = None


def get_active_orchestrator_runtime() -> Optional[OrchestratorRuntime]:
    return _active_runtime


def set_active_orchestrator_runtime(runtime: Optional[OrchestratorRuntime]) -> None:
    global _active_runtime
    _active_runtime = runtime


# ---------------------------------------------------------------------------
# Pydantic Request Models
# ---------------------------------------------------------------------------


class UnlockRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    unlock_token: str = Field(..., min_length=1)


class DeviceEnrollChallengeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    enrollment_code: str = Field(..., min_length=8, max_length=256)


class DeviceEnrollCompleteRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    challenge_id: str = Field(..., min_length=8, max_length=128)
    device_id: str = Field(..., min_length=8, max_length=64)
    browser_key_id: str = Field(..., min_length=16, max_length=64)
    browser_public_key_spki_b64: str = Field(..., min_length=32, max_length=512)
    pop_signature_b64: str = Field(..., min_length=32, max_length=512)


class DeviceHandoffChallengeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    browser_key_id: str = Field(..., min_length=16, max_length=64)


class DeviceHandoffCompleteRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    handoff_id: str = Field(..., min_length=8, max_length=128)
    browser_key_id: str = Field(..., min_length=16, max_length=64)
    signature_b64: str = Field(..., min_length=32, max_length=512)


class CreateIsolatedWorkspaceRequest(BaseModel):
    """Narrowly scoped request for creating an isolated sandbox strictly inside --state-root.

    Forbids extra fields so callers cannot inject arbitrary workspace_path, db_path, or write flags.
    """

    model_config = ConfigDict(extra="forbid")

    label: str = Field(..., min_length=1, max_length=120)
    project_id: Optional[str] = Field(default=None, max_length=64)
    objective: Optional[str] = Field(default="", max_length=2000)
    constraints: List[str] = Field(default_factory=list, max_length=20)


class RegisterPickedFolderRequest(BaseModel):
    """Registers a directory chosen exclusively through the native OS KDE folder picker (read-only).

    Forbids extra fields so callers cannot inject raw workspace_path, db_path, or write permissions.
    `label` is automatically derived from the selected folder name if omitted; `objective` is optional.
    """

    model_config = ConfigDict(extra="forbid")

    folder_pick_id: str = Field(..., min_length=8, max_length=128)
    label: Optional[str] = Field(default=None, max_length=120)
    project_id: Optional[str] = Field(default=None, max_length=64)
    objective: Optional[str] = Field(default="", max_length=2000)
    constraints: List[str] = Field(default_factory=list, max_length=20)


class CreateConversationRequest(BaseModel):
    title: str = Field(default="New Conversation", min_length=1, max_length=200)
    active_hold_id: Optional[str] = None


class RenameConversationRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=120)


class PostMessageRequest(BaseModel):
    content: str = Field(..., min_length=1, max_length=32000)
    linked_task_id: Optional[str] = None
    linked_hold_id: Optional[str] = None
    async_stream: bool = False


class CancelGenerationRequest(BaseModel):
    stream_id: Optional[str] = Field(default=None, max_length=128)
    generation_id: Optional[str] = Field(default=None, max_length=128)
    reason: str = Field(default="owner_stopped_generation", max_length=500)


class EditResubmitMessageRequest(BaseModel):
    content: str = Field(..., min_length=1, max_length=32000)
    async_stream: bool = True


class RegenerateMessageRequest(BaseModel):
    async_stream: bool = True


class DetachStreamRequest(BaseModel):
    reason: str = Field(default="owner_stopped_ui_stream", max_length=500)


class OperatorProofPayload(BaseModel):
    actor_id: str
    action: str
    target_id: str
    nonce: str
    issued_at_epoch: float
    hmac_sha256: str


class StepUpChallengeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    action: str = Field(..., min_length=2, max_length=80)
    target_id: str = Field(..., min_length=1, max_length=128)


class StepUpPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    challenge_id: str = Field(..., min_length=8, max_length=128)
    browser_key_id: Optional[str] = Field(default=None, max_length=64)
    signature_b64: Optional[str] = Field(default=None, max_length=512)
    confirmation_token: Optional[str] = Field(default=None, max_length=256)


class AccountConnectRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    label: str = Field(default="", max_length=60)
    method: Optional[str] = Field(default=None, pattern="^(browser|code)$")
    step_up: Optional[StepUpPayload] = None


class AccountSignInRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    method: Optional[str] = Field(default=None, pattern="^(browser|code)$")
    step_up: Optional[StepUpPayload] = None


class AccountStepUpRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    step_up: Optional[StepUpPayload] = None


class ResolveDecisionRequest(BaseModel):
    expected_task_revision: int
    expected_scope_hash: str = Field(..., min_length=8)
    expected_artifact_sha256: Optional[str] = None
    decision_note: str = Field(default="", max_length=4000)
    operator_proof: Optional[OperatorProofPayload] = None
    step_up: Optional[StepUpPayload] = None


class AnswerClarificationRequest(BaseModel):
    """Ordinary clarification reply (strictly restricted to non-privileged CLARIFICATION gates)."""

    model_config = ConfigDict(extra="forbid")

    answer: str = Field(..., min_length=1, max_length=8000)
    expected_task_revision: Optional[int] = None
    expected_scope_hash: Optional[str] = None
    conversation_id: Optional[str] = None


class TriggerGlobalHoldRequest(BaseModel):
    owner_statement: str = Field(..., min_length=1, max_length=8000)
    operator_proof: Optional[OperatorProofPayload] = None
    step_up: Optional[StepUpPayload] = None


class ClarifyGlobalHoldRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=8000)
    conversation_id: Optional[str] = None
    verified_observations: List[str] = Field(default_factory=list)
    owner_preferences: List[str] = Field(default_factory=list)
    new_constraints: List[str] = Field(default_factory=list)
    unresolved_assumptions: List[str] = Field(default_factory=list)
    operator_proof: Optional[OperatorProofPayload] = None


class ReplanGlobalHoldRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    owner_clarification: str = Field(default="", max_length=8000)
    changed_requirements: List[str] = Field(default_factory=list, max_length=32)
    affected_task_ids: Optional[List[str]] = None


class ReleaseGlobalHoldRequest(BaseModel):
    expected_plan_revision: int
    expected_proposed_plan_hash: str = Field(..., min_length=8)
    resume_note: str = Field(default="", max_length=4000)
    operator_proof: Optional[OperatorProofPayload] = None
    step_up: Optional[StepUpPayload] = None


class SaveFloodgateKeyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    api_key: str = Field(..., min_length=8, max_length=512)
    operator_proof: Optional[OperatorProofPayload] = None
    step_up: Optional[StepUpPayload] = None


class ProviderUpsertRequest(BaseModel):
    """Adds or edits a provider. `api_key` goes straight to the system keyring, bound to this address; never stored
    anywhere else and never returned."""

    model_config = ConfigDict(extra="forbid")
    provider_id: Optional[str] = Field(None, max_length=32)
    label: str = Field(..., min_length=1, max_length=80)
    adapter: str = Field(..., max_length=40)
    base_url: str = Field(..., min_length=8, max_length=500)
    credential_source: str = Field("none", max_length=20)
    env_var: Optional[str] = Field(None, max_length=64)
    api_key: Optional[str] = Field(None, min_length=1, max_length=4096)
    billing: str = Field("provider", max_length=20)
    options: Dict[str, Any] = Field(default_factory=dict)
    preset: Optional[str] = Field(None, max_length=40)
    confirm_env_key_for_address: bool = False
    step_up: Optional[StepUpPayload] = None


class StepUpOnlyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    step_up: Optional[StepUpPayload] = None


class RoleModelSpec(BaseModel):
    model_config = ConfigDict(extra="forbid")
    model_id: str = Field(..., min_length=1, max_length=200)
    display_name: Optional[str] = Field(None, max_length=120)
    provider: Optional[str] = Field(None, max_length=32)
    max_output_tokens_oneshot: Optional[int] = Field(None, ge=1, le=1_000_000)
    max_output_tokens_correction: Optional[int] = Field(None, ge=1, le=1_000_000)
    temperature: Optional[float] = Field(None, ge=0.0, le=2.0)
    streaming: bool = True
    cost_class: Optional[str] = Field(None, max_length=10)
    pricing: Optional[Dict[str, Any]] = None


class RoleAssignRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    provider_id: str = Field(..., min_length=2, max_length=32)
    model: RoleModelSpec
    fallback: Optional[RoleModelSpec] = None
    step_up: Optional[StepUpPayload] = None


class DeleteFloodgateKeyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    operator_proof: Optional[OperatorProofPayload] = None
    step_up: Optional[StepUpPayload] = None


class CreateProjectPolicyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    approved_actions: List[str] = Field(..., min_length=1, max_length=12)
    approved_external_agents: List[str] = Field(default_factory=list, max_length=4)
    # Deprecated optional budget fields accepted for backward API compatibility only (ignored; no local caps enforced)
    max_total_spend_micro_usd: int = Field(default=0, ge=0, le=50_000_000)
    max_request_micro_usd: int = Field(default=0, ge=0, le=5_000_000)
    max_total_dispatches: int = Field(default=0, ge=0, le=500)
    max_external_agent_runs: int = Field(default=0, ge=0, le=100)
    external_agent_wall_time_seconds: int = Field(default=180, ge=15, le=600)
    ttl_seconds: float = Field(default=0.0, ge=0.0, le=604800.0)
    approval_note: str = Field(default="", max_length=500)
    operator_proof: Optional[OperatorProofPayload] = None
    step_up: Optional[StepUpPayload] = None


class PolicyStatusActionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    operator_proof: Optional[OperatorProofPayload] = None
    step_up: Optional[StepUpPayload] = None


class WorkerStartRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    mode: str = Field(default="live", pattern="^(live|offline-demo)$")
    external_agent: str = Field(default="none", pattern="^(none|codex|claude_code|antigravity)$")
    external_agent_fallback: List[str] = Field(default_factory=list, max_length=2)
    auto_handoff: bool = True
    operator_proof: Optional[OperatorProofPayload] = None
    step_up: Optional[StepUpPayload] = None


class WorkerControlRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    operator_proof: Optional[OperatorProofPayload] = None
    step_up: Optional[StepUpPayload] = None


class ReviewNotionProjectRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    notion_project: str = Field(..., min_length=32, max_length=1000)
    conversation_id: Optional[str] = Field(default=None, max_length=128)


class ApproveNotionProjectRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    proposal_id: str = Field(..., min_length=8, max_length=64)
    digest: str = Field(..., pattern="^[0-9a-f]{64}$")
    conversation_id: Optional[str] = Field(default=None, max_length=128)
    operator_proof: Optional[OperatorProofPayload] = None
    step_up: Optional[StepUpPayload] = None


class RevokeNotionProjectRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    decision_id: str = Field(..., min_length=8, max_length=64)


class WorkspaceAccessRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    read_only_workspace: bool
    create_default_contract: bool = False
    allowed_write_paths: List[str] = Field(default_factory=list, max_length=25)
    test_command: Optional[List[str]] = Field(default=None, max_length=16)
    operator_proof: Optional[OperatorProofPayload] = None
    step_up: Optional[StepUpPayload] = None


# ---------------------------------------------------------------------------
# Internal Helpers
# ---------------------------------------------------------------------------


def _effective_live_conversation_enabled(
    rt: OrchestratorRuntime,
    store: ProjectStateStore,
    project_id: str,
) -> bool:
    """Computes truthful effective live-chat availability (no local budget expiration)."""
    if rt.live_conversation_enabled:
        return True
    active_policy = store.get_active_project_execution_policy(project_id)
    if active_policy is not None:
        return "conversation" in (active_policy.get("approved_actions") or ())
    # Existing project with an obsolete EXPIRED/EXHAUSTED legacy budget policy remains usable!
    latest_policy = store.get_latest_project_execution_policy(project_id)
    if latest_policy is not None and str(latest_policy.get("status") or "").upper() in ("EXPIRED", "EXHAUSTED"):
        return "conversation" in (latest_policy.get("approved_actions") or ())
    return False


def _standing_authorization_ready(store: ProjectStateStore, project_id: str) -> bool:
    """True unless the owner explicitly REVOKED or PAUSED project access."""
    latest_policy = store.get_latest_project_execution_policy(project_id)
    if latest_policy is None:
        return True
    return str(latest_policy.get("status") or "").upper() not in ("REVOKED", "PAUSED")


def _maybe_auto_wake_authorized_worker(
    rt: OrchestratorRuntime,
    entry: RegisteredProjectEntry,
    store: ProjectStateStore,
    *,
    reason: str,
    actor_id: str,
) -> Dict[str, Any]:
    """Automatically wakes or starts the detached worker ONLY when authorized execution work is queued.

    Fail-closed invariants:
      - NEVER wakes/starts under an active GLOBAL_HUMAN_REJECTION_HOLD.
      - NEVER overrides explicit operator PAUSED or STOPPED state.
      - NEVER bypasses REVOKE, EXPIRED, PAUSED, or conversation-only policies.
      - NEVER starts a worker for ordinary greetings or zero-queued-work projects.
    """
    proj = store.get_project(entry.project_id)
    if proj is None:
        return {"woken": False, "started": False, "reason": "PROJECT_NOT_FOUND"}

    if store.get_active_global_rejection_hold(entry.project_id) is not None:
        return {"woken": False, "started": False, "reason": "GLOBAL_HOLD_ACTIVE"}

    op_state = str(proj.get("operator_run_state") or "RUNNING").strip().upper()
    if op_state in ("PAUSED", "STOPPED"):
        return {"woken": False, "started": False, "reason": f"OPERATOR_{op_state}"}

    now_ep = float(rt.clock_fn())
    active_pol = store.get_active_project_execution_policy(entry.project_id)

    if active_pol is not None and rt.operator_boundary is not None:
        try:
            rt.operator_boundary.ensure_key_initialized()
            sync_grants_from_active_project_policy(
                store=store,
                boundary=rt.operator_boundary,
                frozen_config=rt.frozen_config,
                project_id=entry.project_id,
                workspace_dir=entry.workspace_path,
                now_epoch=now_ep,
            )
        except Exception:
            pass

    has_exec_policy = policy_authorizes_background_execution(active_pol)
    wf_grant = store.get_active_live_project_authorization(entry.project_id, grant_category="workflow")
    ext_grant = store.get_active_external_agent_authorization(entry.project_id)
    if not (has_exec_policy or wf_grant is not None or ext_grant is not None):
        return {
            "woken": False,
            "started": False,
            "reason": "CONVERSATION_ONLY_POLICY" if active_pol is not None else "NO_ACTIVE_EXECUTION_AUTHORIZATION",
        }

    # Verify genuine queued work exists (unplanned non-empty objective OR non-terminal tasks)
    tasks = store.list_tasks(entry.project_id)
    has_pending_tasks = any(
        str(t.get("status") or "").upper() not in ("COMPLETED", "SUPERSEDED")
        for t in tasks
    )
    pol_actions = {str(a).strip().lower() for a in ((active_pol or {}).get("approved_actions") or ())}
    wf_actions = {str(a).strip().lower() for a in ((wf_grant or {}).get("approved_actions") or ())}
    can_plan = bool({"plan", "plan_correction"} & (pol_actions | wf_actions))
    needs_initial_plan = (
        int(proj.get("plan_revision") or 0) == 0
        and len(tasks) == 0
        and bool(str(proj.get("objective") or "").strip())
        and can_plan
    )
    has_plannable_work_item = False
    if can_plan:
        try:
            has_plannable_work_item = WorkBacklog(store).has_plannable(entry.project_id)
        except Exception:
            has_plannable_work_item = False
    if not (needs_initial_plan or has_pending_tasks or has_plannable_work_item):
        return {"woken": False, "started": False, "reason": "NO_QUEUED_EXECUTION_WORK"}

    lock = inspect_service_lock(entry.state_dir)
    if lock.get("locked") and lock.get("pid_alive"):
        notify_local_service_wakeup(entry.state_dir, reason=reason)
        return {
            "woken": True,
            "started": False,
            "already_running": True,
            "reason": reason,
        }

    if rt.operator_boundary is None:
        return {"woken": False, "started": False, "reason": "OPERATOR_BOUNDARY_UNCONFIGURED"}

    # For real OS spawns (non-mock), verify that each role's provider has its key before spawning
    if rt.worker_spawner is None:
        ready, why = rt.live_credential_readiness()
        if not ready:
            return {"woken": False, "started": False, "reason": why}

    has_contract = bool(compute_workspace_contract_sha256(entry.workspace_path))
    eff_ext_agent = "none"
    eff_ext_fallback: List[str] = []
    if active_pol is not None and not entry.read_only_workspace and has_contract:
        pol_agents = [
            str(a).strip().lower()
            for a in (active_pol.get("approved_external_agents") or ())
            if str(a).strip().lower() in ("codex", "claude_code", "antigravity")
        ]
        if pol_agents:
            eff_ext_agent = pol_agents[0]
            eff_ext_fallback = pol_agents[1:]

    try:
        res = start_project_worker(
            state_root=rt.state_root,
            project_state_dir=entry.state_dir,
            operator_key_path=rt.operator_boundary.key_path,
            project_id=entry.project_id,
            store=store,
            project_db_path=entry.db_path,
            mode="live",
            external_agent=eff_ext_agent,
            external_agent_fallback=eff_ext_fallback,
            auto_handoff=bool(eff_ext_fallback),
            spawner=rt.worker_spawner,
        )
        store.record_orchestrator_event(
            project_id=entry.project_id,
            event_type="WORKER_AUTO_WOKEN",
            severity="INFO",
            payload={
                "reason": reason,
                "actor": actor_id,
                "started": bool(res.get("started")),
                "already_running": bool(res.get("already_running")),
                "pid": res.get("pid"),
                "effective_external_agent": eff_ext_agent,
            },
        )
        return {
            "woken": True,
            "started": bool(res.get("started")),
            "already_running": bool(res.get("already_running")),
            "pid": res.get("pid"),
            "reason": reason,
        }
    except Exception as exc:
        return {
            "woken": False,
            "started": False,
            "reason": sanitize_text_for_api(str(exc)),
        }


def _json_sanitized(payload: Any, *, status_code: int = 200) -> JSONResponse:
    return JSONResponse(content=sanitize_api_payload(payload), status_code=status_code)


def _format_sse_frame(
    *,
    event_seq: Optional[int],
    event_type: str,
    data: Dict[str, Any],
) -> str:
    safe_data = sanitize_api_payload(data)
    lines: List[str] = []
    if event_seq is not None:
        lines.append(f"id: {int(event_seq)}")
    safe_ev = sanitize_text_for_api(event_type).replace("\n", "").replace("\r", "").strip() or "message"
    lines.append(f"event: {safe_ev}")
    lines.append(f"data: {json.dumps(safe_data, sort_keys=True)}")
    return "\n".join(lines) + "\n\n"


def _compute_readonly_artifact_diff(
    entry: RegisteredProjectEntry,
    artifact: Dict[str, Any],
) -> Dict[str, Any]:
    payload_text = str(artifact.get("payload_text") or "")
    extracted: Dict[str, str] = {}
    for m in _FILE_BLOCK_RE.finditer(payload_text):
        rel = m.group("path").strip()
        body = m.group("body")
        extracted[rel] = body + ("\n" if not body.endswith("\n") else "")
    file_diffs: List[Dict[str, Any]] = []
    ws_root = entry.workspace_path
    for rel_path, proposed_content in sorted(extracted.items()):
        try:
            resolved = resolve_contained_workspace_path(ws_root, rel_path)
        except (PermissionError, ValueError) as exc:
            file_diffs.append({
                "relative_path": rel_path,
                "status": "PATH_OUTSIDE_WORKSPACE_BLOCKED",
                "reason": str(exc),
                "unified_diff": "",
            })
            continue
        if resolved.exists() and resolved.is_file():
            try:
                existing_text = resolved.read_text(encoding="utf-8", errors="replace")
            except OSError as exc:
                existing_text = f"<unreadable: {exc}>"
            status_label = "MODIFIED" if existing_text != proposed_content else "UNCHANGED"
        else:
            existing_text = ""
            status_label = "ADDED"
        diff_lines = list(
            difflib.unified_diff(
                existing_text.splitlines(keepends=True),
                proposed_content.splitlines(keepends=True),
                fromfile=f"a/{rel_path}",
                tofile=f"b/{rel_path}",
                n=3,
            )
        )
        file_diffs.append({
            "relative_path": rel_path,
            "status": status_label,
            "unified_diff": "".join(diff_lines),
        })
    return {
        "artifact_id": artifact["artifact_id"],
        "project_id": artifact["project_id"],
        "task_id": artifact.get("task_id"),
        "role": artifact["role"],
        "model_id": artifact["model_id"],
        "turn_type": artifact["turn_type"],
        "response_origin": artifact["response_origin"],
        "content_sha256": artifact["content_sha256"],
        "sha256_verified": True,
        "read_only": True,
        "extracted_file_count": len(file_diffs),
        "file_diffs": file_diffs,
        "payload_preview": payload_text[:12000],
    }


def _build_routing_payload(
    runtime: OrchestratorRuntime,
    store: ProjectStateStore,
    project_id: str,
) -> Dict[str, Any]:
    cfg = runtime.frozen_config
    route_states = store.list_model_route_states(project_id)
    honesty = runtime.inspect_live_availability_honesty()
    paid_bench_allowed, paid_bench_reason = get_frozen_paid_dispatch_policy()

    def _serialize_role(role_name: str) -> Dict[str, Any]:
        rcfg = cfg.get_role(role_name)
        cond = rcfg.conditional_fallback_candidate
        return {
            "role": rcfg.role,
            "primary": {
                "model_id": rcfg.primary.model_id,
                "endpoint": rcfg.primary.endpoint,
                "role_slot": "PRIMARY",
                "provisional": bool(rcfg.primary.provisional_status),
                "provisional_status": rcfg.primary.provisional_status,
                "enabled": bool(rcfg.primary.enabled),
            },
            "fallback": (
                {
                    "model_id": rcfg.fallback.model_id,
                    "endpoint": rcfg.fallback.endpoint,
                    "role_slot": "FALLBACK",
                    "provisional": bool(rcfg.fallback.provisional_status),
                    "provisional_status": rcfg.fallback.provisional_status,
                    "enabled": bool(rcfg.fallback.enabled),
                }
                if rcfg.fallback is not None
                else None
            ),
            "conditional_fallback": (
                {
                    "model_id": cond.model_id,
                    "display_name": cond.display_name,
                    "provider": cond.provider,
                    "enabled": bool(cond.enabled),
                    "status": cond.status,
                    "enablement_prerequisites": list(cond.enablement_prerequisites),
                }
                if cond is not None
                else None
            ),
            "enabled_route_chain": [m.model_id for m in rcfg.enabled_route_chain()],
        }

    return {
        "project_id": project_id,
        "frozen_routing": {
            "luna": _serialize_role("luna"),
            "sol": _serialize_role("sol"),
        },
        "persisted_route_states": route_states,
        "live_availability": honesty,
        "live_conversation_enabled": runtime.live_conversation_enabled,
        "paid_benchmark_dispatch_allowed": paid_bench_allowed,
        "paid_benchmark_dispatch_policy_note": paid_bench_reason,
    }


# ---------------------------------------------------------------------------
# Router Factory
# ---------------------------------------------------------------------------


def create_orchestrator_router(
    runtime_getter: Callable[[], Optional[OrchestratorRuntime]] = get_active_orchestrator_runtime,
) -> APIRouter:
    """Creates the `/api/orchestrator` APIRouter bound to `runtime_getter`."""
    router = APIRouter(prefix="/api/orchestrator", tags=["orchestrator"])

    def _require_runtime() -> OrchestratorRuntime:
        rt = runtime_getter()
        if rt is None:
            raise HTTPException(
                status_code=503,
                detail="ORCHESTRATOR_NOT_CONFIGURED: start via backend/orchestrator_server.py with explicit --state-root.",
            )
        return rt

    # ---------------- Server Identity & Authentication Endpoints ----------------

    def _session_public_payload(sess: OwnerSessionRecord) -> Dict[str, Any]:
        return {
            "authenticated": True,
            "session_id": sess.session_id,
            "actor_id": sess.actor_id,
            "csrf_token": sess.csrf_token,
            "expires_at_epoch": sess.expires_at_epoch,
            "inactivity_expires_at_epoch": sess.inactivity_expires_at_epoch,
            "absolute_expires_at_epoch": sess.absolute_expires_at_epoch,
            "auth_method": sess.auth_method,
            "device_id": sess.device_id,
            "device_label": sess.device_label,
            "browser_key_id": sess.browser_key_id,
            "device_expires_at_epoch": sess.device_expires_at_epoch,
            "can_auto_sign_operator_proof": False,
        }

    @router.get("/server-identity")
    def get_server_identity(request: Request):
        """Loopback-only non-secret server identity probe used by the local launcher to detect port/service mismatch."""
        rt = _require_runtime()
        rt.session_manager.validate_request_boundary(request, is_mutation=False)
        return _json_sanitized({
            "service": "luna-sol-orchestrator",
            "server_instance_id": rt.server_instance_id,
            "state_root_sha256": rt.state_root_hash,
            "live_conversation_enabled": rt.live_conversation_enabled,
            "backend_code_fingerprint": rt.backend_code_fingerprint,
            "benchmark_archive_available": bool(getattr(rt, "benchmark_archive_mounted", False)),
        })

    @router.post("/auth/unlock")
    def auth_unlock(req: UnlockRequest, request: Request, response: Response):
        rt = _require_runtime()
        rt.session_manager.validate_request_boundary(request, is_mutation=True)
        sess = rt.session_manager.exchange_unlock_token(
            unlock_token=req.unlock_token,
            request=request,
            response=response,
        )
        return sanitize_api_payload(_session_public_payload(sess))

    @router.get("/auth/session")
    def auth_session(request: Request):
        rt = _require_runtime()
        rt.session_manager.validate_request_boundary(request, is_mutation=False)
        # Passive session probe does NOT extend sliding inactivity expiration
        sess = rt.session_manager.get_valid_session(request, touch_activity=False)
        if sess is None:
            return _json_sanitized({
                "authenticated": False,
                "actor_id": None,
                "explicitly_locked": rt.session_manager._explicitly_locked,
                "can_auto_sign_operator_proof": False,
            })
        return _json_sanitized(_session_public_payload(sess))

    @router.post("/auth/logout")
    @router.post("/auth/lock")
    def auth_logout(request: Request, response: Response):
        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True, touch_activity=False)
        revoked_count = rt.session_manager.revoke_session(
            request,
            response,
            explicit_lock=True,
            actor_id=sess.actor_id,
        )
        return sanitize_api_payload({
            "authenticated": False,
            "logged_out": True,
            "explicitly_locked": True,
            "revoked_sessions_count": revoked_count,
        })

    @router.get("/auth/devices")
    def list_trusted_devices(request: Request):
        """Read-only summary of enrolled trusted devices (public keys/metadata only; revocation is CLI-only)."""
        rt = _require_runtime()
        rt.session_manager.require_session(request, require_csrf=False, touch_activity=False)
        now = float(rt.clock_fn())
        devices = [rec.to_public_summary(now=now) for rec in rt.device_store.list_devices(include_inactive=True)]
        return _json_sanitized({
            "state_root": str(rt.state_root),
            "devices": devices,
            "revocation_cli_only": True,
            "can_auto_sign_operator_proof": False,
        })

    @router.post("/auth/device-enroll/challenge")
    def device_enroll_challenge(req: DeviceEnrollChallengeRequest, request: Request):
        rt = _require_runtime()
        rt.session_manager.validate_request_boundary(
            request,
            is_mutation=True,
            require_strict_same_origin_fetch=True,
        )
        sess = rt.session_manager.require_session(request, require_csrf=True, touch_activity=True)
        result = rt.session_manager.issue_browser_enroll_challenge(
            enrollment_code=req.enrollment_code,
            session=sess,
            request=request,
        )
        return _json_sanitized(result)

    @router.post("/auth/device-enroll/complete")
    def device_enroll_complete(req: DeviceEnrollCompleteRequest, request: Request):
        rt = _require_runtime()
        rt.session_manager.validate_request_boundary(
            request,
            is_mutation=True,
            require_strict_same_origin_fetch=True,
        )
        sess = rt.session_manager.require_session(request, require_csrf=True, touch_activity=True)
        activated = rt.session_manager.complete_browser_enroll(
            challenge_id=req.challenge_id,
            device_id=req.device_id,
            browser_key_id=req.browser_key_id,
            browser_public_key_spki_b64=req.browser_public_key_spki_b64,
            pop_signature_b64=req.pop_signature_b64,
            session=sess,
            request=request,
        )
        return _json_sanitized({
            "enrolled": True,
            "device": activated.to_public_summary(now=float(rt.clock_fn())),
            "can_auto_sign_operator_proof": False,
        })

    @router.get("/auth/device-enroll/status")
    def device_enroll_status(
        request: Request,
        device_id: str = Query(..., min_length=8, max_length=64),
        browser_key_id: Optional[str] = Query(None, min_length=16, max_length=64),
    ):
        """Idempotent status check so a browser can reconcile if the completion HTTP ACK was lost."""
        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=False, touch_activity=False)
        rec = rt.device_store.get_device(device_id)
        if rec is None or rec.owner_actor != sess.actor_id:
            return _json_sanitized({"found": False, "committed_for_browser_key": False, "status": "NOT_FOUND"})
        committed_match = (
            rec.status == "ACTIVE"
            and browser_key_id is not None
            and rec.browser_key_id == browser_key_id
        )
        return _json_sanitized({
            "found": True,
            "device_id": rec.device_id,
            "status": rec.status,
            "committed_for_browser_key": committed_match,
            "device": rec.to_public_summary(now=float(rt.clock_fn())),
        })

    @router.post("/auth/device-handoff/challenge")
    def device_handoff_challenge(req: DeviceHandoffChallengeRequest, request: Request):
        """Returns a fresh single-use browser challenge ONLY for a matching armed browser-profile key."""
        rt = _require_runtime()
        rt.session_manager.validate_request_boundary(
            request,
            is_mutation=True,
            require_strict_same_origin_fetch=True,
        )
        challenge = rt.session_manager.issue_browser_handoff_challenge(
            browser_key_id=req.browser_key_id,
            request=request,
        )
        return _json_sanitized(challenge)

    @router.post("/auth/device-handoff/complete")
    def device_handoff_complete(req: DeviceHandoffCompleteRequest, request: Request, response: Response):
        """Atomically verifies browser-profile ECDSA P-256 signature and establishes HttpOnly SameSite=Strict session."""
        rt = _require_runtime()
        rt.session_manager.validate_request_boundary(
            request,
            is_mutation=True,
            require_strict_same_origin_fetch=True,
        )
        sess = rt.session_manager.complete_browser_handoff(
            handoff_id=req.handoff_id,
            browser_key_id=req.browser_key_id,
            signature_b64=req.signature_b64,
            request=request,
            response=response,
        )
        return sanitize_api_payload(_session_public_payload(sess))

    @router.post("/auth/auto-enroll/challenge")
    def auto_enroll_challenge(request: Request):
        """Returns the single-use first-launch auto-enroll challenge armed via SO_PEERCRED launcher IPC (or 404)."""
        rt = _require_runtime()
        rt.session_manager.validate_request_boundary(
            request,
            is_mutation=True,
            require_strict_same_origin_fetch=True,
        )
        ch = rt.session_manager.issue_auto_enroll_challenge(request)
        return _json_sanitized(ch)

    @router.post("/auth/auto-enroll/complete")
    def auto_enroll_complete(req: DeviceEnrollCompleteRequest, request: Request, response: Response):
        """Completes first-launch one-click device pairing & establishes HttpOnly SameSite=Strict session."""
        rt = _require_runtime()
        rt.session_manager.validate_request_boundary(
            request,
            is_mutation=True,
            require_strict_same_origin_fetch=True,
        )
        activated, sess = rt.session_manager.complete_auto_enroll(
            challenge_id=req.challenge_id,
            device_id=req.device_id,
            browser_key_id=req.browser_key_id,
            browser_public_key_spki_b64=req.browser_public_key_spki_b64,
            pop_signature_b64=req.pop_signature_b64,
            request=request,
            response=response,
        )
        return sanitize_api_payload({
            **_session_public_payload(sess),
            "enrolled_device": activated.to_public_summary(now=float(rt.clock_fn())),
        })

    @router.post("/auth/step-up/challenge")
    def issue_step_up_challenge(req: StepUpChallengeRequest, request: Request):
        """Issues a 60-second single-use target-bound confirmation challenge for privileged UI actions."""
        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True)
        ch = rt.session_manager.issue_step_up_challenge(
            session=sess,
            request=request,
            action=req.action,
            target_id=req.target_id,
        )
        return _json_sanitized(ch)

    # ---------------- Provider Credentials Vault Status (Never Exposes Raw Secrets) ----------------

    @router.get("/credentials/status")
    def get_credentials_status(request: Request):
        """Reports whether the roles' providers have the keys they need, and FloodGate's key state (ZERO secret leakage).

        `provider_ready` / `provider_reason` cover whichever providers the roles use; `uses_floodgate` says whether any of
        them is FloodGate, so FloodGate-specific wording and its key dialog are shown only then.
        """
        rt = _require_runtime()
        rt.session_manager.require_session(request, require_csrf=False, touch_activity=False)
        val, src = resolve_floodgate_api_key(
            state_root=rt.state_root,
            keyring=rt.keyring,
            allow_env_fallback=True,
        )
        op = rt.operational_config
        ready, why = rt.live_credential_readiness()
        return _json_sanitized({
            "floodgate_configured": bool(val),
            "source": src,
            "keyring_available": src != "keyring_unavailable",
            "keyring_name": keyring_display_name(),
            "provider_ready": bool(ready),
            "provider_reason": why,
            "uses_floodgate": True if op is None else op.uses_floodgate(),
            "live_availability": rt.inspect_live_availability_honesty(),
        })

    @router.post("/credentials/floodgate")
    def save_floodgate_credential(req: SaveFloodgateKeyRequest, request: Request):
        """Stores FloodGate API key strictly inside the system keyring (never logged, never in SQLite or browser storage)."""
        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True)
        rt.session_manager.verify_step_up_or_operator_proof(
            boundary=rt.operator_boundary,
            proof_payload=req.operator_proof.model_dump() if req.operator_proof else None,
            step_up_payload=req.step_up.model_dump() if req.step_up else None,
            session=sess,
            request=request,
            expected_action="configure_provider_credential",
            expected_target_id="floodgate",
        )
        try:
            rt.keyring.store_provider_credential(
                state_root=rt.state_root,
                provider="floodgate",
                secret_value=req.api_key.strip(),
            )
        except KeyringUnavailableError as exc:
            raise HTTPException(status_code=503, detail=f"KEYRING_UNAVAILABLE: {exc}") from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return _json_sanitized({
            "stored": True,
            "provider": "floodgate",
            "source": "kde_wallet",
        })

    @router.delete("/credentials/floodgate")
    def delete_floodgate_credential(request: Request):
        """Removes FloodGate API key from KDE Wallet."""
        rt = _require_runtime()
        rt.session_manager.require_session(request, require_csrf=True)
        try:
            deleted = rt.keyring.delete_provider_credential(state_root=rt.state_root, provider="floodgate")
        except KeyringUnavailableError as exc:
            raise HTTPException(status_code=503, detail=f"KEYRING_UNAVAILABLE: {exc}") from exc
        return _json_sanitized({"deleted": bool(deleted), "provider": "floodgate"})

    # ---------------- Intelligence settings: providers and role assignment (integration/runtime_config.py) ----------------
    # Reading never contacts a provider. Model discovery is a plain GET of the provider's model list (free) and sends
    # the key only to the address it was saved for. Every change needs the owner's step-up confirmation, is written
    # signed with this installation's key, and only re-derives grants for the actions the owner's policy already
    # allows: a provider or model change never broadens a project's permissions.

    def _intelligence_view(rt: Any) -> Dict[str, Any]:
        from integration.runtime_config import ADAPTERS, PRESETS, binding_for_profile, resolve_profile_credential

        op = rt.operational_config
        view = op.summary() if op is not None else {"origin": "injected_configuration", "roles": {}, "providers": []}
        creds: Dict[str, Any] = {}
        for prof in (op.profiles.values() if op is not None else ()):
            if prof["credential"]["source"] == "none":
                creds[prof["id"]] = {"status": "not_required", "usable": True}
                continue
            try:
                if binding_for_profile(prof) is None:
                    val, src = resolve_floodgate_api_key(state_root=rt.state_root, keyring=rt.keyring,
                                                         allow_env_fallback=True)
                    status = ("keyring" if src == "kde_wallet" else src) if val else src
                else:
                    val, status = resolve_profile_credential(prof, state_root=rt.state_root, keyring=rt.keyring)
            except Exception:
                val, status = None, "keyring_unavailable"
            creds[prof["id"]] = {"status": status, "usable": bool(val)}
            val = None
        view["credentials"] = creds
        view["presets"] = [dict(p) for p in PRESETS]
        view["adapters"] = {k: {"label": v["label"], "endpoint": v["endpoint"]} for k, v in ADAPTERS.items()
                            if k != "floodgate"}
        view["availability_note"] = ("Availability is not checked automatically. 'Discover models' asks the provider "
                                     "for its model list; that is not proof that a model will answer.")
        return view

    def _write_intelligence(rt: Any, doc: Dict[str, Any]) -> None:
        from integration.runtime_config import RuntimeConfigError, write_operational_config

        try:
            write_operational_config(rt.state_root, doc, boundary=rt.operator_boundary)
        except RuntimeConfigError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        rt.reload_operational_config()

    def _intelligence_doc(rt: Any) -> Dict[str, Any]:
        from integration.runtime_config import current_document

        if rt.operational_config is None or rt.operator_boundary is None:
            raise HTTPException(status_code=409, detail="INTELLIGENCE_SETTINGS_UNAVAILABLE: this runtime uses a fixed "
                                                        "configuration.")
        return current_document(rt.state_root, rt.operational_config)

    @router.get("/intelligence/settings")
    def get_intelligence_settings(request: Request):
        rt = _require_runtime()
        rt.session_manager.require_session(request, require_csrf=False, touch_activity=False)
        return _json_sanitized(_intelligence_view(rt))

    @router.post("/intelligence/providers")
    def upsert_intelligence_provider(req: ProviderUpsertRequest, request: Request):
        from integration.runtime_config import RuntimeConfigError, endpoint_origin, upsert_provider

        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True)
        _account_step_up(sess, request, req, "provider_configure", req.provider_id or "new")
        doc = _intelligence_doc(rt)
        if req.api_key is not None and req.credential_source != "keyring":
            raise HTTPException(status_code=400, detail="KEY_NEEDS_KEYRING: a key typed here is kept in the system "
                                                        "keyring; choose 'system keyring' as its place.")
        before = next((p for p in doc.get("providers") or [] if p.get("id") == req.provider_id), None)
        try:
            new_doc, pid = upsert_provider(
                doc, provider_id=req.provider_id, label=req.label, adapter=req.adapter, base_url=req.base_url,
                credential_source=req.credential_source, env_var=req.env_var, billing=req.billing,
                options=req.options, preset=req.preset, key_saved_for_address=req.api_key is not None,
                confirm_env_key_for_address=req.confirm_env_key_for_address)
        except RuntimeConfigError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        prof = next(p for p in new_doc["providers"] if p["id"] == pid)
        origin = endpoint_origin(prof["base_url"])
        if req.api_key is not None:
            try:
                rt.keyring.store_provider_credential(state_root=rt.state_root, provider=prof["credential"]["keyring_id"],
                                                     endpoint_origin=origin, secret_value=req.api_key.strip())
            except KeyringUnavailableError as exc:
                raise HTTPException(status_code=503, detail=f"KEYRING_UNAVAILABLE: {exc}") from exc
            except ValueError as exc:
                raise HTTPException(status_code=400, detail=str(exc)) from exc
        _write_intelligence(rt, new_doc)
        # A key saved for the old address is never used for a new one; remove it instead of leaving it behind.
        old_cred = (before or {}).get("credential") or {}
        if before is not None and old_cred.get("source") == "keyring" and old_cred.get("bound_origin") and (
                prof["credential"]["source"] != "keyring" or old_cred.get("bound_origin") != origin):
            try:
                rt.keyring.delete_provider_credential(state_root=rt.state_root, provider=old_cred.get("keyring_id") or pid,
                                                      endpoint_origin=old_cred["bound_origin"])
            except Exception:
                pass
        return _json_sanitized({"saved": True, "provider_id": pid, "settings": _intelligence_view(rt)})

    @router.post("/intelligence/providers/{provider_id}/remove")
    def remove_intelligence_provider(provider_id: str, req: StepUpOnlyRequest, request: Request):
        from integration.runtime_config import RuntimeConfigError, remove_provider

        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True)
        _account_step_up(sess, request, req, "provider_disconnect", provider_id)
        doc = _intelligence_doc(rt)
        before = next((p for p in doc.get("providers") or [] if p.get("id") == provider_id), None)
        try:
            new_doc = remove_provider(doc, provider_id)
        except RuntimeConfigError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        _write_intelligence(rt, new_doc)
        cred = (before or {}).get("credential") or {}
        key_removed = False
        if cred.get("source") == "keyring" and cred.get("bound_origin") and provider_id != "floodgate":
            try:
                key_removed = bool(rt.keyring.delete_provider_credential(
                    state_root=rt.state_root, provider=cred.get("keyring_id") or f"p-{provider_id}",
                    endpoint_origin=cred["bound_origin"]))
            except Exception:
                key_removed = False
        return _json_sanitized({"removed": True, "key_removed": key_removed, "settings": _intelligence_view(rt)})

    @router.post("/intelligence/providers/{provider_id}/models")
    def discover_intelligence_models(provider_id: str, request: Request):
        """Asks the provider for its model list (GET, never a model call). The key goes only to its own address."""
        from integration.provider_adapters import adapter_for
        from integration.runtime_config import binding_for_profile, resolve_profile_credential

        rt = _require_runtime()
        rt.session_manager.require_session(request, require_csrf=True)
        op = rt.operational_config
        prof = op.profiles.get(provider_id) if op is not None else None
        if prof is None:
            raise HTTPException(status_code=404, detail="UNKNOWN_PROVIDER")
        if prof["adapter"] == "floodgate" or binding_for_profile(prof) is None:
            raise HTTPException(status_code=400, detail="FloodGate models come from its signed preflight check.")
        key, status = resolve_profile_credential(prof, state_root=rt.state_root, keyring=rt.keyring)
        if not key and prof["credential"]["required"]:
            return _json_sanitized({"ok": False, "credential_status": status, "models": [],
                                    "error": "No usable key for this provider's address; nothing was sent."})
        res = adapter_for(prof["adapter"]).discover(base_url=prof["base_url"], api_key=key,
                                                    bound_origin=prof["credential"].get("bound_origin") if key else None)
        key = None
        return _json_sanitized({
            "ok": res.ok, "supported": res.supported, "http_status": res.http_status, "error": res.error,
            "models": [{"model_id": m.model_id, "display_name": m.display_name, "context_length": m.context_length,
                        "pricing": m.pricing} for m in res.models],
            "note": "Listed by the provider. A listed model is not proof that it will answer or what it costs.",
        })

    @router.post("/intelligence/roles/{role}")
    def assign_intelligence_role(role: str, req: RoleAssignRequest, request: Request):
        from integration.runtime_config import RuntimeConfigError, assign_role

        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True)
        _account_step_up(sess, request, req, "role_assign", role)
        doc = _intelligence_doc(rt)
        try:
            new_doc = assign_role(doc, role, provider_id=req.provider_id, model=req.model.model_dump(exclude_none=True),
                                  fallback=req.fallback.model_dump(exclude_none=True) if req.fallback else None)
        except (RuntimeConfigError, ValueError, TypeError) as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        _write_intelligence(rt, new_doc)
        return _json_sanitized({"saved": True, "settings": _intelligence_view(rt)})

    @router.post("/intelligence/roles/{role}/clear")
    def clear_intelligence_role(role: str, req: StepUpOnlyRequest, request: Request):
        from integration.runtime_config import RuntimeConfigError, clear_role

        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True)
        _account_step_up(sess, request, req, "role_assign", role)
        doc = _intelligence_doc(rt)
        try:
            new_doc = clear_role(doc, role)
        except RuntimeConfigError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        _write_intelligence(rt, new_doc)
        return _json_sanitized({"saved": True, "settings": _intelligence_view(rt)})

    # ---------------- Freeze Integrity ----------------

    # ---------------- Connected Accounts (owner-level; separate from project permissions) ----------------

    def _account_service(sess: Any) -> Any:
        from backend.account_service import AccountService

        rt = _require_runtime()
        return AccountService(
            actor=sess.actor_id, state_root=rt.state_root, registry=rt.registry, operator_boundary=rt.operator_boundary,
            profiles_root=rt.executor_profiles_root, terminal_launcher=rt.account_terminal_launcher,
            controller_factory=rt.account_controller_factory, clock_fn=rt.clock_fn, browser_opener=rt.account_browser_opener,
        )

    def _account_call(fn: Callable[[], Any]) -> Any:
        from integration.executor_accounts import AccountChangeRefused, AccountStateUnreadable

        try:
            return _json_sanitized(fn())
        except AccountStateUnreadable as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc
        except AccountChangeRefused as exc:
            raise HTTPException(status_code=409, detail=f"ACCOUNT_CHANGE_REFUSED: {exc}") from exc
        except KeyError as exc:
            raise HTTPException(status_code=404, detail="ACCOUNT_PROFILE_NOT_FOUND") from exc

    def _account_step_up(sess: Any, request: Request, req: Any, action: str, target: str) -> None:
        rt = _require_runtime()
        rt.session_manager.verify_step_up_or_operator_proof(
            boundary=rt.operator_boundary, proof_payload=None,
            step_up_payload=req.step_up.model_dump() if req.step_up else None,
            session=sess, request=request, expected_action=action, expected_target_id=target,
        )

    @router.get("/accounts")
    def get_connected_accounts(request: Request):
        """The owner's executor accounts, sign-in state, models and quota where the CLI reports them. No secrets."""
        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=False, touch_activity=False)
        return _account_call(lambda: _account_service(sess).overview())

    @router.post("/accounts/{kind}/connect")
    def connect_account(kind: str, req: AccountConnectRequest, request: Request):
        """Creates a private, signed-out profile and opens the CLI's official sign-in for it. Not used until switched to."""
        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True)
        if kind not in ("codex", "claude_code", "antigravity"):
            raise HTTPException(status_code=404, detail="UNKNOWN_EXECUTOR")
        _account_step_up(sess, request, req, "account_connect", kind)
        return _account_call(lambda: _account_service(sess).connect(kind, req.label, req.method))

    @router.post("/accounts/profiles/{profile_id}/sign-in")
    def sign_in_account(profile_id: str, req: AccountSignInRequest, request: Request):
        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True)
        _account_step_up(sess, request, req, "account_sign_in", profile_id)
        return _account_call(lambda: _account_service(sess).sign_in(profile_id, req.method))

    @router.post("/accounts/profiles/{profile_id}/sign-in/reopen")
    def reopen_account_sign_in_page(profile_id: str, request: Request):
        """Opens the open browser sign-in's page again in the owner's browser. Changes no account, so no step-up."""
        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True)
        return _account_call(lambda: _account_service(sess).reopen_sign_in_page(profile_id))

    @router.post("/accounts/profiles/{profile_id}/sign-in/cancel")
    def cancel_account_sign_in(profile_id: str, request: Request):
        """Closes the open sign-in window. Changes no account, so it needs no step-up confirmation."""
        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True)
        return _account_call(lambda: _account_service(sess).cancel_sign_in(profile_id))

    @router.post("/accounts/profiles/{profile_id}/check")
    def check_account(profile_id: str, request: Request):
        """Zero-inference sign-in check (and, for Antigravity, models and quota) inside the run sandbox."""
        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True)
        return _account_call(lambda: _account_service(sess).check(profile_id))

    @router.post("/accounts/profiles/{profile_id}/activate")
    def activate_account(profile_id: str, req: AccountStepUpRequest, request: Request):
        """Owner switch. Refused while any work is in progress; the account must pass a fresh sign-in check."""
        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True)
        _account_step_up(sess, request, req, "account_switch", profile_id)
        return _account_call(lambda: _account_service(sess).activate(profile_id))

    @router.post("/accounts/profiles/{profile_id}/disconnect")
    def disconnect_account(profile_id: str, req: AccountStepUpRequest, request: Request):
        """Runs the CLI's official sign-out in the profile, then deletes the Deciplain profile folder."""
        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True)
        _account_step_up(sess, request, req, "account_disconnect", profile_id)
        return _account_call(lambda: _account_service(sess).disconnect(profile_id))

    @router.get("/freeze")
    def get_freeze_status(request: Request):
        """Integrity of the private benchmark archive, where this installation has one. Not needed to run Deciplain."""
        rt = _require_runtime()
        rt.session_manager.require_session(request, require_csrf=False)
        from integration.freeze_selection import MANIFEST_PATH

        if not MANIFEST_PATH.is_file():
            return _json_sanitized({"ok": None, "archive_present": False,
                                    "note": "This installation has no benchmark archive; nothing to verify."})
        result = verify_freeze_manifest()
        result["archive_present"] = True
        return _json_sanitized(result)

    @router.get("/system/diagnostics")
    def get_system_diagnostics(request: Request):
        """What this installation has and lacks, in plain words (backend/doctor.py). Read-only; never contacts a
        provider, never starts a sign-in, never reveals a key."""
        rt = _require_runtime()
        rt.session_manager.require_session(request, require_csrf=False)
        from backend.doctor import run_diagnostics

        return _json_sanitized(run_diagnostics(state_root=rt.state_root, keyring=rt.keyring,
                                               operational=rt.operational_config))

    # ---------------- Explicit Project Registry & Overview ----------------

    def _classify_decision_kind_readonly(
        dec: Dict[str, Any],
        task: Optional[Dict[str, Any]],
        contract: Optional[ProjectVerificationContract],
    ) -> str:
        is_clarif = (
            is_clarification_gate_type(dec.get("gate_type"))
            and not bool(dec.get("bound_artifact_sha256"))
        )
        if is_clarif and task is not None:
            if task.get("approval_gate_type") and not is_clarification_gate_type(task.get("approval_gate_type")):
                is_clarif = False
            elif contract is not None:
                trig = contract.required_human_gate_for_paths(task.get("scope_paths") or [])
                if trig is not None and not is_clarification_gate_type(trig):
                    is_clarif = False
        return "CLARIFICATION" if is_clarif else "PRIVILEGED_APPROVAL"

    def _build_recent_activity_items(
        proj: Dict[str, Any],
        snap: Dict[str, Any],
    ) -> List[Dict[str, Any]]:
        """Builds compact, authoritative execution activity items strictly from persisted SQLite state."""
        items: List[Dict[str, Any]] = []
        tasks = snap.get("tasks") or []
        tasks_by_id = {t["task_id"]: t for t in tasks}

        if proj.get("plan_revision", 0) > 0 and tasks:
            items.append({
                "id": f"plan_rev_{proj.get('plan_revision')}",
                "kind": "plan",
                "actor": "sol",
                "status": "info",
                "title": f"{ARCHITECT} planned {len(tasks)} task{'s' if len(tasks) != 1 else ''} (revision {proj.get('plan_revision')})",
                "detail": ", ".join(f"{t['task_id']}: {t['title']}" for t in tasks[:4])[:220],
                "timestamp_utc": proj.get("updated_at_utc"),
            })

        for run in (snap.get("external_agent_runs") or [])[-6:]:
            kind_raw = str(run.get("agent_kind") or "agent").lower()
            agent_label = {"claude_code": "Claude Code", "codex": "Codex", "antigravity": "Antigravity"}.get(kind_raw, kind_raw)
            model_txt = (str(run["reported_model_id"]) if run.get("reported_model_id")
                         else (f"{run['requested_model_id']} requested, model not reported" if run.get("requested_model_id") else "model not reported"))
            origin_txt = {"INSTALLED_CLI": "installed CLI", "SUBSTITUTE_EXECUTABLE": "simulated (test double)"}.get(
                str(run.get("execution_origin") or ""), "origin not recorded")
            st = str(run.get("status") or "").upper()
            tone = "success" if st == "COMPLETED" else ("danger" if st in ("FAILED", "REJECTED", "CRASHED") else "active")
            tid = run.get("task_id")
            items.append({
                "id": f"ext_{run.get('run_id')}",
                "kind": "external_agent",
                "actor": kind_raw,
                "task_id": tid,
                "status": tone,
                "title": f"{agent_label} — {st.replace('_', ' ').title()}" + (f" ({tid})" if tid else ""),
                "detail": (f"{model_txt} · {origin_txt}" + (f" · {run['error_message']}" if run.get("error_message") else ""))[:220],
                "timestamp_utc": run.get("finished_at_utc") or run.get("completed_at_utc") or run.get("started_at_utc") or run.get("created_at_utc"),
            })

        for ver in (snap.get("verification_results") or [])[-6:]:
            passed = bool(ver.get("passed"))
            tid = ver.get("task_id")
            blockers = ver.get("blockers") or []
            p_cnt = ver.get("test_passed_count")
            t_cnt = ver.get("test_total_count")
            tests_str = f" ({p_cnt}/{t_cnt} checks passed)" if t_cnt is not None else ""
            items.append({
                "id": f"ver_{ver.get('verification_id')}",
                "kind": "verification",
                "actor": "verifier",
                "task_id": tid,
                "status": "success" if passed else "danger",
                "title": f"Verification {'passed' if passed else 'failed'}{f' — {tid}' if tid else ''}{tests_str}",
                "detail": (
                    str(blockers[0])[:220]
                    if (not passed and blockers)
                    else ("Isolated checks and policy boundaries verified." if passed else "Verification did not pass; inspect evidence in Activity & Tasks.")
                ),
                "timestamp_utc": ver.get("created_at_utc"),
            })

        for corr in (snap.get("correction_history") or [])[-5:]:
            tid = corr.get("task_id")
            resolved = bool(corr.get("resolved"))
            items.append({
                "id": f"corr_{corr.get('correction_id')}",
                "kind": "correction",
                "actor": "sol",
                "task_id": tid,
                "status": "success" if resolved else "warning",
                "title": f"{ARCHITECT} requested correction{f' for {tid}' if tid else ''}" + (" (resolved)" if resolved else ""),
                "detail": str(corr.get("feedback_summary") or corr.get("reason") or "Bounded correction cycle recorded.")[:220],
                "timestamp_utc": corr.get("created_at_utc"),
            })

        for t in tasks:
            st = str(t.get("status") or "").upper()
            if st in ("IN_PROGRESS", "AWAITING_VERIFICATION", "NEEDS_CORRECTION", "WAITING_FOR_HUMAN", "AWAITING_HUMAN_APPROVAL", "ROLE_UNAVAILABLE_BLOCKED", "FAILED", "SAFE_STOPPED"):
                rec = t.get("recommended_execution_agent")
                rec_lbl = "Claude Code" if rec == "claude_code" else ("Codex" if rec == "codex" else None)
                tone = "danger" if st in ("ROLE_UNAVAILABLE_BLOCKED", "FAILED", "SAFE_STOPPED") else ("warning" if "WAITING" in st or "AWAITING_HUMAN" in st or st == "NEEDS_CORRECTION" else "active")
                items.append({
                    "id": f"task_{t['task_id']}_{st}",
                    "kind": "task_state",
                    "actor": str(t.get("assigned_role") or "sol"),
                    "task_id": t["task_id"],
                    "status": tone,
                    "title": f"{t['task_id']}: {t['title']} — {st.replace('_', ' ').title()}",
                    "detail": (f"Recommended execution agent: {rec_lbl}." if rec_lbl else str(t.get("description") or "")[:180]),
                    "timestamp_utc": t.get("updated_at_utc") or t.get("created_at_utc"),
                })

        for h in (snap.get("global_rejection_holds") or [])[-3:]:
            hst = str(h.get("status") or "")
            items.append({
                "id": f"hold_{h.get('hold_id')}_{hst}",
                "kind": "global_hold",
                "actor": "owner" if hst in ("HOLD_ACTIVE", HOLD_REQUESTED) else "sol",
                "status": "success" if hst == "AUTHORIZED_TO_RESUME" else "danger",
                "title": (
                    "Project-wide hold released"
                    if hst == "AUTHORIZED_TO_RESUME"
                    else f"{ARCHITECT} proposed a revised plan under Global Hold"
                    if hst == "UPDATED_PLAN_PROPOSED"
                    else "Project is stopping; the stop is not confirmed yet"
                    if hst == HOLD_REQUESTED
                    else "Project-wide Global Hold active"
                ),
                "detail": str(h.get("trigger_statement") or "")[:200],
                "timestamp_utc": h.get("updated_at_utc") or h.get("created_at_utc"),
            })

        # Sort chronologically descending by timestamp, keeping deterministic order
        items.sort(key=lambda x: str(x.get("timestamp_utc") or ""), reverse=True)
        return items[:14]

    def _build_project_continuity_overview(
        proj: Dict[str, Any],
        snap: Dict[str, Any],
        conversations: List[Dict[str, Any]],
    ) -> Dict[str, Any]:
        """Summarizes cross-conversation continuity strictly from persisted SQLite records."""
        completed_tasks = [
            {
                "task_id": t["task_id"],
                "title": t["title"],
                "assigned_role": t["assigned_role"],
                "updated_at_utc": t.get("updated_at_utc"),
            }
            for t in (snap.get("tasks") or [])
            if t.get("status") == "COMPLETED"
        ]
        approved_decisions = []
        unresolved_questions = []
        for dec in snap.get("human_decisions") or []:
            st = str(dec.get("status") or "").upper()
            is_clarif = is_clarification_gate_type(dec.get("gate_type")) and not bool(dec.get("bound_artifact_sha256"))
            if st in ("APPROVED", "CLARIFIED"):
                approved_decisions.append({
                    "decision_id": dec["decision_id"],
                    "task_id": dec["task_id"],
                    "decision_kind": "CLARIFICATION" if is_clarif else "PRIVILEGED_APPROVAL",
                    "summary": str(dec.get("prompt_summary") or "")[:160],
                    "decision_note": str(dec.get("decision_note") or "")[:200],
                    "resolved_at_utc": dec.get("resolved_at_utc"),
                })
            elif st == "PENDING":
                unresolved_questions.append({
                    "decision_id": dec["decision_id"],
                    "task_id": dec["task_id"],
                    "decision_kind": "CLARIFICATION" if is_clarif else "PRIVILEGED_APPROVAL",
                    "summary": str(dec.get("prompt_summary") or "")[:180],
                    "parked_over_5m": bool(dec.get("timeout_alert_emitted")),
                })
        return {
            "objective": proj.get("objective") or "",
            "constraints": list(proj.get("constraints") or []),
            "plan_revision": proj.get("plan_revision", 0),
            "completed_tasks": completed_tasks[-10:],
            "approved_decisions": approved_decisions[-10:],
            "unresolved_questions": unresolved_questions[:10],
            "conversations_count": len(conversations),
        }

    @router.get("/pending-decisions")
    def list_cross_project_pending_decisions(request: Request):
        """Read-only aggregation of pending clarifications, approvals, and active Global Holds across projects.

        Strictly read-only; never mutates SQLite and never presents per-project budgets as a shared global cap.
        """
        rt = _require_runtime()
        rt.session_manager.require_session(request, require_csrf=False, touch_activity=False)
        items: List[Dict[str, Any]] = []
        total_clarifs = 0
        total_approvals = 0
        total_holds = 0
        for entry in rt.registry.list_projects():
            if not entry.db_path.exists():
                continue
            store = ProjectStateStore(
                entry.db_path,
                enable_orchestrator_v2_schema=True,
                enforce_private_mode=True,
            )
            proj = store.get_project(entry.project_id)
            if proj is None:
                continue
            snap = store.export_project_snapshot(entry.project_id)
            tasks_by_id = {t["task_id"]: t for t in (snap.get("tasks") or [])}
            contract: Optional[ProjectVerificationContract] = None
            c_path = entry.workspace_path / "verification_contract.json"
            if c_path.is_file():
                try:
                    contract = ProjectVerificationContract.from_json_file(c_path)
                except Exception:
                    contract = None

            active_hold = store.get_active_global_rejection_hold(entry.project_id)
            if active_hold is not None:
                total_holds += 1
                items.append({
                    "item_id": f"hold:{entry.project_id}:{active_hold['hold_id']}",
                    "project_id": entry.project_id,
                    "project_label": entry.label,
                    "item_kind": "GLOBAL_HOLD",
                    "hold_id": active_hold["hold_id"],
                    "decision_id": None,
                    "task_id": None,
                    "gate_type": "GLOBAL_HUMAN_REJECTION_HOLD",
                    "status": active_hold["status"],
                    "title": (
                        "Revised plan ready for review"
                        if active_hold["status"] == "UPDATED_PLAN_PROPOSED"
                        else "Project is stopping"
                        if active_hold["status"] == HOLD_REQUESTED
                        else "Project-wide hold awaiting explanation"
                    ),
                    "summary": str(active_hold.get("trigger_statement") or "")[:240],
                    "parked_over_5m": False,
                    "created_at_utc": active_hold.get("created_at_utc"),
                })

            for dec in snap.get("human_decisions") or []:
                if dec.get("status") != "PENDING":
                    continue
                task = tasks_by_id.get(dec.get("task_id"))
                kind = _classify_decision_kind_readonly(dec, task, contract)
                if kind == "CLARIFICATION":
                    total_clarifs += 1
                else:
                    total_approvals += 1
                items.append({
                    "item_id": f"dec:{entry.project_id}:{dec['decision_id']}",
                    "project_id": entry.project_id,
                    "project_label": entry.label,
                    "item_kind": kind,
                    "hold_id": None,
                    "decision_id": dec["decision_id"],
                    "task_id": dec.get("task_id"),
                    "task_title": task.get("title") if task else None,
                    "gate_type": dec.get("gate_type"),
                    "status": dec.get("status"),
                    "title": (
                        f"Clarification needed — {dec.get('task_id')}"
                        if kind == "CLARIFICATION"
                        else f"Approval needed — {dec.get('task_id')}"
                    ),
                    "summary": str(dec.get("prompt_summary") or "")[:240],
                    "parked_over_5m": bool(dec.get("timeout_alert_emitted")),
                    "created_at_utc": dec.get("created_at_utc"),
                })

        items.sort(key=lambda x: (0 if x["item_kind"] == "GLOBAL_HOLD" else (1 if x["item_kind"] == "PRIVILEGED_APPROVAL" else 2), str(x.get("created_at_utc") or "")))
        return _json_sanitized({
            "total_attention_count": len(items),
            "total_pending_clarifications": total_clarifs,
            "total_pending_approvals": total_approvals,
            "total_active_holds": total_holds,
            "per_project_budgets_isolated": True,
            "items": items,
        })

    @router.get("/projects")
    def list_projects(request: Request):
        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=False)
        items = []
        any_live_conv = bool(rt.live_conversation_enabled)
        for entry in rt.registry.list_projects():
            proj_summary: Optional[Dict[str, Any]] = None
            proj_live_conv = bool(rt.live_conversation_enabled)
            pending_clarifs = 0
            pending_approvals = 0
            active_hold_id: Optional[str] = None
            worker_running = False
            worker_status_label: Optional[str] = None
            tasks_total = 0
            tasks_completed = 0
            if entry.db_path.exists():
                store = ProjectStateStore(
                    entry.db_path,
                    enable_orchestrator_v2_schema=True,
                    enforce_private_mode=True,
                )
                proj = store.get_project(entry.project_id)
                if proj is not None:
                    proj_summary = {
                        "status": proj["status"],
                        "plan_revision": proj["plan_revision"],
                        "plan_hash": proj["plan_hash"],
                        "active_luna_model": proj["active_luna_model"],
                        "active_sol_model": proj["active_sol_model"],
                    }
                    snap = store.export_project_snapshot(entry.project_id)
                    tasks_list = snap.get("tasks") or []
                    tasks_total = len(tasks_list)
                    tasks_completed = sum(1 for t in tasks_list if t.get("status") == "COMPLETED")
                    tasks_by_id = {t["task_id"]: t for t in tasks_list}
                    for dec in snap.get("human_decisions") or []:
                        if dec.get("status") != "PENDING":
                            continue
                        kind = _classify_decision_kind_readonly(dec, tasks_by_id.get(dec.get("task_id")), None)
                        if kind == "CLARIFICATION":
                            pending_clarifs += 1
                        else:
                            pending_approvals += 1
                    ah = store.get_active_global_rejection_hold(entry.project_id)
                    if ah is not None:
                        active_hold_id = ah["hold_id"]
                    try:
                        ws = inspect_local_service_status(
                            state_dir=entry.state_dir,
                            project_id=entry.project_id,
                            store=store,
                            boundary=rt.operator_boundary,
                        )
                        worker_running = bool(ws.get("service_running"))
                        lw = ws.get("latest_worker") or {}
                        worker_status_label = str(lw.get("status") or ws.get("operator_run_state") or "") or None
                    except Exception:
                        pass
                proj_live_conv = _effective_live_conversation_enabled(rt, store, entry.project_id)
                proj_standing_ready = _standing_authorization_ready(store, entry.project_id)
                if proj_live_conv:
                    any_live_conv = True
            else:
                proj_standing_ready = True
            items.append({
                **entry.to_public_dict(),
                "project_state": proj_summary,
                "live_conversation_enabled": proj_live_conv,
                "standing_authorization_ready": proj_standing_ready,
                "budget_enforcement_enabled": False,
                "has_verification_contract": bool(compute_workspace_contract_sha256(entry.workspace_path)),
                "pending_decisions_count": pending_clarifs + pending_approvals,
                "pending_clarifications_count": pending_clarifs,
                "pending_approvals_count": pending_approvals,
                "active_hold_id": active_hold_id,
                "worker_running": worker_running,
                "worker_status": worker_status_label,
                "tasks_total": tasks_total,
                "tasks_completed": tasks_completed,
            })
        return _json_sanitized({
            "state_root": str(rt.state_root),
            "operator_key_path": str(rt.operator_boundary.key_path) if rt.operator_boundary is not None else None,
            "owner_actor": sess.actor_id,
            "live_conversation_enabled": any_live_conv,
            "canonical_system_repo_readonly": True,
            "projects": items,
        })

    @router.post("/projects/isolated")
    def create_isolated_workspace(req: CreateIsolatedWorkspaceRequest, request: Request):
        """Creates a strictly contained, read-only isolated local workspace inside --state-root."""
        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True)
        raw_pid = (req.project_id or "").strip()
        if not raw_pid:
            slug = re.sub(r"[^a-z0-9]+", "_", req.label.strip().lower()).strip("_")
            raw_pid = (slug[:48] or "workspace")
        try:
            entry, proj = rt.registry.create_isolated_workspace(
                project_id=raw_pid,
                label=req.label.strip(),
                objective=(req.objective or "").strip(),
                constraints=req.constraints,
                active_luna_model=rt.frozen_config.luna.primary.model_id,
                active_sol_model=rt.frozen_config.sol.primary.model_id,
            )
        except FileExistsError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        store = ProjectStateStore(
            entry.db_path,
            enable_orchestrator_v2_schema=True,
            enforce_private_mode=True,
        )
        store.record_orchestrator_event(
            project_id=entry.project_id,
            event_type="PROJECT_INITIALIZED",
            severity="INFO",
            payload={
                "project_id": entry.project_id,
                "label": entry.label,
                "created_by": sess.actor_id,
                "isolated_under_state_root": True,
                "read_only_workspace": entry.read_only_workspace,
            },
        )
        return _json_sanitized(
            {
                "state_root": str(rt.state_root),
                "project": {
                    **entry.to_public_dict(),
                    "project_state": {
                        "status": proj["status"],
                        "plan_revision": proj["plan_revision"],
                        "plan_hash": proj["plan_hash"],
                        "active_luna_model": proj["active_luna_model"],
                        "active_sol_model": proj["active_sol_model"],
                    },
                    "live_conversation_enabled": rt.live_conversation_enabled,
                },
            },
            status_code=201,
        )

    @router.post("/projects/pick-folder")
    def pick_local_folder_native(request: Request):
        """Shows the desktop's own folder dialog out-of-band and returns an opaque handle for the chosen folder."""
        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True)
        if not rt.folder_picks.try_acquire_picker():
            raise HTTPException(
                status_code=409,
                detail="FOLDER_PICKER_BUSY: a local folder selection dialog is already open.",
            )
        try:
            selected = rt.native_folder_picker()
        except RuntimeError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc
        finally:
            rt.folder_picks.release_picker()

        if not selected:
            return _json_sanitized({"cancelled": True})

        try:
            pick_id, resolved, is_canonical = rt.folder_picks.create_pick(
                selected_path=selected,
                session_id=sess.session_id,
                actor_id=sess.actor_id,
            )
        except (PermissionError, FileNotFoundError, OSError) as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc

        slug = re.sub(r"[^a-z0-9]+", "_", resolved.name.lower()).strip("_")[:48] or "local_project"
        return _json_sanitized({
            "cancelled": False,
            "folder_pick_id": pick_id,
            "display_name": resolved.name or slug,
            "suggested_project_id": slug,
            "path_preview": str(resolved),
            "read_only_enforced": True,
            "is_canonical_system_repo": is_canonical,
            "expires_in_seconds": int(rt.folder_picks.ttl_seconds),
        })

    @router.post("/projects/register-picked")
    def register_picked_folder_readonly(req: RegisterPickedFolderRequest, request: Request):
        """Registers a single-use OS-picked directory strictly in read-only mode."""
        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True)
        picked_path = rt.folder_picks.consume_pick(
            pick_id=req.folder_pick_id,
            session_id=sess.session_id,
            actor_id=sess.actor_id,
        )
        derived_label = (req.label or "").strip() or picked_path.name or "Local Project"
        raw_pid = (req.project_id or "").strip()
        if not raw_pid:
            slug = re.sub(r"[^a-z0-9]+", "_", derived_label.lower()).strip("_")
            raw_pid = slug[:48] or "local_project"
        try:
            entry, proj = rt.registry.register_approved_readonly_folder(
                project_id=raw_pid,
                workspace_path=picked_path,
                label=derived_label,
                objective=(req.objective or "").strip(),
                constraints=req.constraints,
                active_luna_model=rt.frozen_config.luna.primary.model_id,
                active_sol_model=rt.frozen_config.sol.primary.model_id,
            )
        except FileExistsError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        store = ProjectStateStore(
            entry.db_path,
            enable_orchestrator_v2_schema=True,
            enforce_private_mode=True,
        )
        store.record_orchestrator_event(
            project_id=entry.project_id,
            event_type="PROJECT_REGISTERED_READONLY",
            severity="INFO",
            payload={
                "project_id": entry.project_id,
                "label": entry.label,
                "registered_by": sess.actor_id,
                "registration_source": "native_kde_folder_picker",
                "read_only_workspace": True,
            },
        )
        return _json_sanitized(
            {
                "state_root": str(rt.state_root),
                "project": {
                    **entry.to_public_dict(),
                    "project_state": {
                        "status": proj["status"],
                        "plan_revision": proj["plan_revision"],
                        "plan_hash": proj["plan_hash"],
                        "active_luna_model": proj["active_luna_model"],
                        "active_sol_model": proj["active_sol_model"],
                    },
                    "live_conversation_enabled": rt.live_conversation_enabled,
                },
            },
            status_code=201,
        )

    @router.get("/projects/{project_id}/overview")
    def get_project_overview(project_id: str, request: Request):
        rt = _require_runtime()
        # Passive SSE stream NEVER extends sliding inactivity expiration (`touch_activity=False`)
        sess = rt.session_manager.require_session(request, require_csrf=False, touch_activity=False)
        entry, store = rt.registry.open_project_store(project_id)
        proj = store.get_project(entry.project_id)
        if proj is None:
            raise HTTPException(status_code=404, detail=f"Project {entry.project_id!r} not initialized in store.")
        active_hold = store.settle_requested_hold(entry.project_id)
        snap = store.export_project_snapshot(entry.project_id)
        tasks = snap["tasks"]
        pending_decisions = [d for d in snap["human_decisions"] if d["status"] == "PENDING"]
        if active_hold is not None:
            prop_hash = (
                ProjectStateStore.compute_plan_hash(active_hold["updated_plan"])
                if active_hold.get("updated_plan")
                else None
            )
            active_hold = {
                **active_hold,
                "base_plan_revision": proj["plan_revision"] if proj else None,
                "proposed_plan_hash": prop_hash,
                "five_minute_timeout_releases_hold": False,
            }
        unresolved = [o for o in snap["external_outcomes"] if o["outcome_status"] == "UNRESOLVED_LIABILITY"]
        conversations = store.list_conversations(entry.project_id)
        active_streams = [
            s for s in store.list_stream_checkpoints(entry.project_id)
            if s["status"] in ("ACTIVE", "INTERRUPTED", "ABORTED_UI_DETACHED")
        ]
        worker_status = inspect_local_service_status(
            state_dir=entry.state_dir,
            project_id=entry.project_id,
            store=store,
            boundary=rt.operator_boundary,
        )
        routing = _build_routing_payload(rt, store, entry.project_id)
        active_policy = store.get_active_project_execution_policy(entry.project_id)
        latest_policy = store.get_latest_project_execution_policy(entry.project_id)
        effective_live_conv = _effective_live_conversation_enabled(rt, store, entry.project_id)
        standing_ready = _standing_authorization_ready(store, entry.project_id)
        return _json_sanitized({
            "registry_entry": entry.to_public_dict(),
            "project": proj,
            "task_counts": {
                "total": len(tasks),
                "completed": sum(1 for t in tasks if t["status"] == "COMPLETED"),
                "pending": sum(1 for t in tasks if t["status"] == "PENDING"),
                "in_progress": sum(1 for t in tasks if t["status"] == "IN_PROGRESS"),
                "blocked": sum(1 for t in tasks if "BLOCKED" in str(t["status"]) or "WAITING" in str(t["status"])),
            },
            "pending_human_decisions_count": len(pending_decisions),
            "active_global_hold": active_hold,
            "active_policy": active_policy,
            "latest_policy_status": latest_policy.get("status") if latest_policy else None,
            "policy_allows_background_execution": policy_authorizes_background_execution(active_policy),
            "budget_enforcement_enabled": False,
            "standing_authorization_ready": standing_ready,
            "conversations_count": len(conversations),
            "tracked_streams": active_streams,
            "financial_summary": {
                "effective_liability_micro_usd": snap["effective_liability_micro_usd"],
                "unresolved_liability_count": len(unresolved),
                "project_cumulative_dispatches": snap["project_cumulative_dispatches"],
                "project_cumulative_external_runs": snap["project_cumulative_external_runs"],
            },
            "routing": routing,
            "worker": {
                "service_running": worker_status["service_running"],
                "latest_worker": worker_status["latest_worker"],
                "operator_run_state": worker_status["operator_run_state"],
            },
            "live_conversation_enabled": effective_live_conv,
            "has_verification_contract": bool(compute_workspace_contract_sha256(entry.workspace_path)),
            "is_canonical_system_repo": is_canonical_system_repo_path(entry.workspace_path),
            "browser_grant_issuance_supported": False,
            "continuity": _build_project_continuity_overview(proj, snap, conversations),
            "recent_activity": _build_recent_activity_items(proj, snap),
        })

    # ---------------- Conversations, Messages & Stream Detachment ----------------

    @router.get("/projects/{project_id}/conversations")
    def list_conversations(project_id: str, request: Request):
        rt = _require_runtime()
        # Passive SSE stream NEVER extends sliding inactivity expiration (`touch_activity=False`)
        sess = rt.session_manager.require_session(request, require_csrf=False, touch_activity=False)
        entry, store = rt.registry.open_project_store(project_id)
        return _json_sanitized({
            "project_id": entry.project_id,
            # display_title is derived for display only (no model call, stored titles untouched).
            "conversations": annotate_display_titles(store, entry.project_id, store.list_conversations(entry.project_id)),
            "live_conversation_enabled": _effective_live_conversation_enabled(rt, store, entry.project_id),
        })

    @router.post("/projects/{project_id}/conversations")
    def create_conversation(project_id: str, req: CreateConversationRequest, request: Request):
        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True)
        entry, store = rt.registry.open_project_store(project_id)
        if store.get_project(entry.project_id) is None:
            raise HTTPException(status_code=404, detail=f"Project {entry.project_id!r} not initialized.")
        conv = store.create_conversation(
            project_id=entry.project_id,
            title=req.title.strip(),
            active_hold_id=req.active_hold_id,
        )
        ev = store.record_orchestrator_event(
            project_id=entry.project_id,
            conversation_id=conv["conversation_id"],
            event_type="CONVERSATION_CREATED",
            severity="INFO",
            payload={
                "conversation_id": conv["conversation_id"],
                "title": conv["title"],
                "created_by": sess.actor_id,
            },
        )
        return _json_sanitized({"conversation": conv, "event": ev}, status_code=201)

    @router.post("/projects/{project_id}/conversations/{conversation_id}/rename")
    def rename_conversation(project_id: str, conversation_id: str, req: RenameConversationRequest, request: Request):
        """Owner-chosen conversation title. Session + CSRF; touches nothing but the title."""
        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True)
        entry, store = rt.registry.open_project_store(project_id)
        existing = store.get_conversation(conversation_id)
        if existing is None or existing.get("project_id") != entry.project_id:
            raise HTTPException(status_code=404, detail="Conversation not found in this project.")
        title = " ".join(req.title.split())
        if not title:
            raise HTTPException(status_code=422, detail="Title cannot be empty.")
        conv = store.update_conversation(conversation_id, title=title)
        ev = store.record_orchestrator_event(
            project_id=entry.project_id,
            conversation_id=conversation_id,
            event_type="CONVERSATION_RENAMED",
            severity="INFO",
            payload={
                "conversation_id": conversation_id,
                "previous_title": existing.get("title"),
                "title": conv["title"],
                "renamed_by": sess.actor_id,
            },
        )
        conv = dict(conv)
        conv["display_title"], conv["display_title_source"] = conv["title"], "explicit"
        return _json_sanitized({"conversation": conv, "event": ev})

    @router.get("/projects/{project_id}/conversations/{conversation_id}/messages")
    def list_conversation_messages(
        project_id: str,
        conversation_id: str,
        request: Request,
        limit: int = Query(200, ge=1, le=1000),
    ):
        rt = _require_runtime()
        # Passive SSE stream NEVER extends sliding inactivity expiration (`touch_activity=False`)
        sess = rt.session_manager.require_session(request, require_csrf=False, touch_activity=False)
        entry, store = rt.registry.open_project_store(project_id)
        conv = store.get_conversation(conversation_id)
        if conv is None or conv["project_id"] != entry.project_id:
            raise HTTPException(
                status_code=404,
                detail=f"Conversation {conversation_id!r} not found in project {entry.project_id!r}.",
            )
        msgs = store.list_conversation_messages(conversation_id, project_id=entry.project_id, limit=limit)
        ckpts = store.list_stream_checkpoints(entry.project_id, conversation_id=conversation_id)
        links = store.list_conversation_task_links(project_id=entry.project_id, conversation_id=conversation_id)
        return _json_sanitized({
            "project_id": entry.project_id,
            "conversation": conv,
            "messages": msgs,
            "stream_checkpoints": ckpts,
            "task_links": links,
        })

    def _post_process_conversation_result(
        *,
        rt: OrchestratorRuntime,
        entry: RegisteredProjectEntry,
        store: ProjectStateStore,
        conversation_id: str,
        owner_actor: str,
        content_text: str,
        result: Dict[str, Any],
        allow_objective_and_worker_wakeup: bool = True,
    ) -> Dict[str, Any]:
        if result.get("reason") == "LIVE_CONVERSATION_DISABLED" and "transport_diagnostics" not in result:
            latest_pol = store.get_latest_project_execution_policy(entry.project_id)
            latest_st = str((latest_pol or {}).get("status") or "").upper()
            if latest_st == "REVOKED":
                auth_sum = "Project access was revoked by the owner. Re-enable permissions in Project Controls before sending model requests (no HTTP request was attempted)."
            elif latest_st == "PAUSED":
                auth_sum = "Project access is paused by the owner. Resume permissions in Project Controls before sending model requests (no HTTP request was attempted)."
            else:
                auth_sum = "Live conversation is not enabled in this project's nonfinancial permissions (no HTTP request was attempted)."
            dis_diag = build_transport_diagnostics(
                error_category=ERROR_CATEGORY_LOCAL_AUTH,
                failure_origin="local_authorization",
                summary=auth_sum,
                model_id=rt.frozen_config.sol.primary.model_id,
                endpoint=rt.frozen_config.sol.primary.endpoint,
                http_request_attempted=False,
                validation_request_attempted=False,
                inference_request_dispatched=False,
                provider_response_received=False,
            )
            result["transport_diagnostics"] = dis_diag
            result["error_category"] = dis_diag["error_category"]
            result["failure_origin"] = dis_diag["failure_origin"]
            result["http_request_attempted"] = False
            result["validation_request_attempted"] = False
            result["inference_request_dispatched"] = False
            result["provider_response_received"] = False
        if result.get("global_hold_activated"):
            if rt.operator_boundary is not None and store.get_active_project_execution_policy(entry.project_id) is not None:
                try:
                    sync_grants_from_active_project_policy(
                        store=store,
                        boundary=rt.operator_boundary,
                        frozen_config=rt.frozen_config,
                        project_id=entry.project_id,
                        workspace_dir=entry.workspace_path,
                        now_epoch=float(rt.clock_fn()),
                    )
                except Exception:
                    pass
            try:
                notify_local_service_wakeup(entry.state_dir, reason="global_hold_entered")
            except Exception:
                pass
        else:
            conv_intent = result.get("conversation_intent") or {}
            objective_recorded = False
            worker_wakeup: Optional[Dict[str, Any]] = None
            if (
                allow_objective_and_worker_wakeup
                and conv_intent.get("is_project_objective")
                and not result.get("error")
                and not result.get("cancelled_by_owner")
                and store.get_active_global_rejection_hold(entry.project_id) is None
            ):
                cur_proj = store.get_project(entry.project_id)
                if cur_proj is not None and int(cur_proj.get("plan_revision") or 0) == 0 and not str(cur_proj.get("objective") or "").strip():
                    store.update_project_objective(
                        entry.project_id,
                        content_text.strip(),
                        only_if_empty=True,
                    )
                    objective_recorded = True
                    store.record_orchestrator_event(
                        project_id=entry.project_id,
                        conversation_id=conversation_id,
                        event_type="PROJECT_OBJECTIVE_CAPTURED",
                        severity="INFO",
                        payload={
                            "actor": owner_actor,
                            "objective_preview": content_text.strip()[:240],
                        },
                    )
                elif cur_proj is not None and not chat_work_intake_enabled():
                    # Default: a follow-up objective typed in chat is recorded, never queued for execution
                    # (approval is not inferred from prose; approve work in Notion instead).
                    store.record_orchestrator_event(
                        project_id=entry.project_id,
                        conversation_id=conversation_id,
                        event_type="OWNER_FOLLOW_UP_OBJECTIVE_NOT_QUEUED",
                        severity="INFO",
                        payload={
                            "actor": owner_actor,
                            "objective_preview": content_text.strip()[:240],
                            "reason": "chat work intake disabled; approve the task in Notion to queue it",
                        },
                    )
                elif cur_proj is not None:
                    # Opt-in (DECIPLAIN_CHAT_WORK_INTAKE=1): each follow-up becomes its own durable backlog item
                    # (deduplicated by owner message id), planned after the current work.
                    try:
                        msg_ref = str(result.get("owner_message_id") or "").strip() or (
                            "sha256:" + hashlib.sha256(f"{conversation_id}\n{content_text.strip()}".encode("utf-8")).hexdigest()[:32]
                        )
                        first_line = content_text.strip().splitlines()[0] if content_text.strip() else ""
                        wi_res = WorkBacklog(store).enqueue(
                            project_id=entry.project_id,
                            source="chat",
                            source_ref=msg_ref,
                            title=first_line[:120],
                            objective_text=content_text.strip(),
                            approval={
                                "channel": "app_chat",
                                "provenance": "AUTHENTICATED_OWNER_MESSAGE",
                                "actor": owner_actor,
                                "conversation_id": conversation_id,
                            },
                        )
                        objective_recorded = wi_res["action"] != "DUPLICATE"
                        store.record_orchestrator_event(
                            project_id=entry.project_id,
                            conversation_id=conversation_id,
                            event_type="WORK_ITEM_QUEUED_FROM_CHAT",
                            severity="INFO",
                            payload={
                                "actor": owner_actor,
                                "work_item_id": wi_res["work_item"]["work_item_id"],
                                "intake_action": wi_res["action"],
                                "objective_preview": content_text.strip()[:240],
                            },
                        )
                    except Exception as wi_exc:
                        store.record_orchestrator_event(
                            project_id=entry.project_id,
                            conversation_id=conversation_id,
                            event_type="WORK_ITEM_CHAT_INTAKE_FAILED",
                            severity="WARNING",
                            payload={"error": redact_incident_text(f"{type(wi_exc).__name__}: {wi_exc}")[:300]},
                        )
                if result.get("dispatched_to_model"):
                    worker_wakeup = _maybe_auto_wake_authorized_worker(
                        rt,
                        entry,
                        store,
                        reason="owner_objective_queued",
                        actor_id=owner_actor,
                    )
            result["objective_recorded"] = objective_recorded
            result["worker_wakeup"] = worker_wakeup
        return result

    def _run_or_start_conversation_turn(
        *,
        rt: OrchestratorRuntime,
        entry: RegisteredProjectEntry,
        store: ProjectStateStore,
        conversation_id: str,
        owner_actor: str,
        content_text: str,
        async_stream: bool,
        linked_task_id: Optional[str] = None,
        linked_hold_id: Optional[str] = None,
        auto_activate_global_hold: bool = True,
        allow_objective_and_worker_wakeup: bool = True,
        existing_owner_message: Optional[Dict[str, Any]] = None,
        owner_message_metadata: Optional[Dict[str, Any]] = None,
        assistant_message_metadata: Optional[Dict[str, Any]] = None,
        turn_action: str = "send",
    ):
        t_receipt = time.perf_counter()
        try:
            t_auth0 = time.perf_counter()
            engine, allow_live_conv = rt.build_conversation_engine_for_project(
                entry, store, owner_actor=owner_actor
            )
            t_auth1 = time.perf_counter()
            prep = engine.prepare_conversation_turn(
                project_id=entry.project_id,
                conversation_id=conversation_id,
                owner_actor=owner_actor,
                owner_message=content_text,
                allow_live_conversation=allow_live_conv,
                allow_synthetic_offline_transport=(
                    not allow_live_conv
                    and rt.allow_synthetic_offline_transport
                    and rt.transport_factory is not None
                ),
                linked_task_id=linked_task_id,
                linked_hold_id=linked_hold_id,
                workspace_dir=entry.workspace_path,
                auto_activate_global_hold_on_explicit_rejection=auto_activate_global_hold,
                existing_owner_message=existing_owner_message,
                owner_message_metadata=owner_message_metadata,
                assistant_message_metadata=assistant_message_metadata,
                turn_action=turn_action,
            )
        except FloodgateTransportError as exc:
            td = exc.transport_diagnostics
            origin = str(td.get("failure_origin") or "")
            status_code = 503 if origin == "keyring_unavailable" else 403
            return _json_sanitized(
                {
                    "detail": str(exc),
                    "error": str(exc),
                    "error_category": td.get("error_category"),
                    "failure_origin": origin or None,
                    "http_request_attempted": bool(td.get("http_request_attempted")),
                    "validation_request_attempted": bool(td.get("validation_request_attempted")),
                    "inference_request_dispatched": bool(td.get("inference_request_dispatched")),
                    "provider_response_received": bool(td.get("provider_response_received")),
                    "transport_diagnostics": td,
                },
                status_code=status_code,
            )
        except PaidDispatchBlockedError as exc:
            diag = build_transport_diagnostics(
                error_category=ERROR_CATEGORY_LOCAL_AUTH,
                failure_origin="local_authorization",
                summary=str(exc),
                model_id=rt.frozen_config.sol.primary.model_id,
                endpoint=rt.frozen_config.sol.primary.endpoint,
                http_request_attempted=False,
                validation_request_attempted=False,
                inference_request_dispatched=False,
                provider_response_received=False,
            )
            return _json_sanitized(
                {
                    "detail": str(exc),
                    "error": str(exc),
                    "error_category": diag["error_category"],
                    "failure_origin": diag["failure_origin"],
                    "http_request_attempted": False,
                    "validation_request_attempted": False,
                    "inference_request_dispatched": False,
                    "provider_response_received": False,
                    "transport_diagnostics": diag,
                },
                status_code=403,
            )
        except LiveAuthorizationError as exc:
            diag = build_transport_diagnostics(
                error_category=ERROR_CATEGORY_LOCAL_AUTH,
                failure_origin="local_authorization",
                summary=str(exc),
                model_id=rt.frozen_config.sol.primary.model_id,
                endpoint=rt.frozen_config.sol.primary.endpoint,
                http_request_attempted=False,
                validation_request_attempted=False,
                inference_request_dispatched=False,
                provider_response_received=False,
            )
            return _json_sanitized(
                {
                    "detail": str(exc),
                    "error": str(exc),
                    "error_category": diag["error_category"],
                    "failure_origin": diag["failure_origin"],
                    "http_request_attempted": False,
                    "validation_request_attempted": False,
                    "inference_request_dispatched": False,
                    "provider_response_received": False,
                    "transport_diagnostics": diag,
                },
                status_code=403,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        if "immediate_result" in prep:
            res = _post_process_conversation_result(
                rt=rt,
                entry=entry,
                store=store,
                conversation_id=conversation_id,
                owner_actor=owner_actor,
                content_text=content_text,
                result=prep["immediate_result"],
                allow_objective_and_worker_wakeup=allow_objective_and_worker_wakeup,
            )
            res["streaming_started"] = False
            return _json_sanitized(res)

        prepared = prep["prepared"]
        timing = dict(prepared.get("local_timing_ms") or {})
        timing["authorization_ms"] = round((t_auth1 - t_auth0) * 1000.0, 2)
        timing["receipt_to_start_ms"] = round((time.perf_counter() - t_receipt) * 1000.0, 2)
        prepared["local_timing_ms"] = timing

        handle = rt.register_active_generation(
            project_id=entry.project_id,
            conversation_id=conversation_id,
            stream_id=prepared["stream_id"],
            message_id=prepared["assistant_msg"]["message_id"],
        )

        if async_stream:
            def _bg_stream_worker() -> None:
                try:
                    bg_result = engine.execute_prepared_conversation_turn(
                        prepared,
                        stream_abort_event=handle.cancel_event,
                        register_cancel_hook=handle.register_hook,
                    )
                    _post_process_conversation_result(
                        rt=rt,
                        entry=entry,
                        store=store,
                        conversation_id=conversation_id,
                        owner_actor=owner_actor,
                        content_text=content_text,
                        result=bg_result,
                        allow_objective_and_worker_wakeup=allow_objective_and_worker_wakeup,
                    )
                except Exception as exc:
                    try:
                        cur = store.get_stream_checkpoint(prepared["stream_id"])
                        st_fail = "ABORTED_UI_DETACHED" if (handle.cancel_event.is_set() or (cur and cur["ui_stop_requested"])) else "FAILED"
                        store.finalize_stream_checkpoint(
                            prepared["stream_id"],
                            status=st_fail,
                            final_text=None,
                            upstream_confirmed_terminated=False,
                            error_summary=str(exc)[:500],
                        )
                    except Exception:
                        pass
                finally:
                    rt.unregister_active_generation(handle)

            t = threading.Thread(
                target=_bg_stream_worker,
                name=f"conv-stream-{handle.generation_id}",
                daemon=True,
            )
            t.start()
            init_role = str(prepared.get("initial_role") or "sol")
            r_dec = prepared.get("route_decision") or {}
            return _json_sanitized({
                "streaming_started": True,
                "generation_id": handle.generation_id,
                "stream_id": prepared["stream_id"],
                "owner_message": prepared["owner_msg"],
                "reply_message": prepared["assistant_msg"],
                "stream_checkpoint": prepared["stream_checkpoint"],
                "dispatched_to_model": True,
                "reason": "STREAM_STARTED",
                "responsible_role": init_role,
                "reasoning_role": init_role,
                "reasoning_model_id": prepared["selected_model"].model_id,
                "routing_path": r_dec.get("routing_path"),
                "routing_reason": r_dec.get("routing_reason"),
                "bridge_role": "luna",
                "luna_bridge_paid_calls": 0,
                "luna_substituted": False,
                "local_timing_ms": timing,
            })

        try:
            sync_result = engine.execute_prepared_conversation_turn(
                prepared,
                stream_abort_event=handle.cancel_event,
                register_cancel_hook=handle.register_hook,
            )
        finally:
            rt.unregister_active_generation(handle)
        res = _post_process_conversation_result(
            rt=rt,
            entry=entry,
            store=store,
            conversation_id=conversation_id,
            owner_actor=owner_actor,
            content_text=content_text,
            result=sync_result,
            allow_objective_and_worker_wakeup=allow_objective_and_worker_wakeup,
        )
        res["streaming_started"] = False
        res["generation_id"] = handle.generation_id
        res["stream_id"] = prepared["stream_id"]
        return _json_sanitized(res)

    @router.post("/projects/{project_id}/conversations/{conversation_id}/messages")
    def post_conversation_message(
        project_id: str,
        conversation_id: str,
        req: PostMessageRequest,
        request: Request,
    ):
        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True)
        entry, store = rt.registry.open_project_store(project_id)
        conv = store.get_conversation(conversation_id)
        if conv is None or conv["project_id"] != entry.project_id:
            raise HTTPException(
                status_code=404,
                detail=f"Conversation {conversation_id!r} not found in project {entry.project_id!r}.",
            )
        # If this conversation has an active previous stream, cancel it cleanly before starting the new turn
        prior_cancel = rt.cancel_active_generation(
            project_id=entry.project_id,
            conversation_id=conversation_id,
            reason="superseded_by_new_owner_message",
        )
        if prior_cancel is not None and prior_cancel.get("stream_id"):
            try:
                store.mark_stream_ui_detached(str(prior_cancel["stream_id"]), reason="superseded_by_new_owner_message")
            except Exception:
                pass
        return _run_or_start_conversation_turn(
            rt=rt,
            entry=entry,
            store=store,
            conversation_id=conversation_id,
            owner_actor=sess.actor_id,
            content_text=req.content,
            async_stream=bool(req.async_stream),
            linked_task_id=req.linked_task_id,
            linked_hold_id=req.linked_hold_id,
            auto_activate_global_hold=True,
            allow_objective_and_worker_wakeup=True,
            turn_action="send",
        )

    @router.post("/projects/{project_id}/conversations/{conversation_id}/cancel")
    def cancel_conversation_generation(
        project_id: str,
        conversation_id: str,
        req: CancelGenerationRequest,
        request: Request,
    ):
        """Immediately cancels the active response generation for a specific conversation.

        Closes the active upstream streaming connection where supported, freezes any received
        partial text so late chunks cannot modify it, preserves billing/liability evidence,
        never claims provider termination unless confirmed, and NEVER interrupts background workers.
        """
        t0 = time.perf_counter()
        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True)
        entry, store = rt.registry.open_project_store(project_id)
        conv = store.get_conversation(conversation_id)
        if conv is None or conv["project_id"] != entry.project_id:
            raise HTTPException(
                status_code=404,
                detail=f"Conversation {conversation_id!r} not found in project {entry.project_id!r}.",
            )
        in_flight = rt.cancel_active_generation(
            project_id=entry.project_id,
            conversation_id=conversation_id,
            stream_id=req.stream_id,
            generation_id=req.generation_id,
            reason=req.reason,
        )
        target_stream_id = (in_flight or {}).get("stream_id") or req.stream_id
        if not target_stream_id:
            ckpts = store.list_stream_checkpoints(entry.project_id, conversation_id=conversation_id)
            active_ck = next((c for c in reversed(ckpts) if c.get("status") == "ACTIVE"), None)
            if active_ck is not None:
                target_stream_id = active_ck["stream_id"]

        updated_ckpt = None
        if target_stream_id:
            try:
                updated_ckpt, _ev = store.mark_stream_ui_detached(
                    str(target_stream_id),
                    reason=f"{req.reason} (by {sess.actor_id})",
                )
            except KeyError:
                updated_ckpt = None

        ack_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        return _json_sanitized({
            "acknowledged": True,
            "project_id": entry.project_id,
            "conversation_id": conversation_id,
            "stream_id": target_stream_id,
            "generation_id": (in_flight or {}).get("generation_id") or req.generation_id,
            "cancelled_in_flight": bool(in_flight is not None and not in_flight.get("was_finished")),
            "already_stopped": bool(
                (in_flight is not None and in_flight.get("already_cancelled"))
                or (updated_ckpt is not None and updated_ckpt.get("status") != "ACTIVE")
                or (in_flight is None and updated_ckpt is None)
            ),
            "upstream_close_attempted": bool((in_flight or {}).get("hooks_invoked", 0) > 0),
            "upstream_confirmed_terminated": False,
            "stream_checkpoint": updated_ckpt,
            "ack_latency_ms": ack_ms,
        })

    @router.post("/projects/{project_id}/conversations/{conversation_id}/messages/{message_id}/edit-resubmit")
    def edit_and_resubmit_message(
        project_id: str,
        conversation_id: str,
        message_id: str,
        req: EditResubmitMessageRequest,
        request: Request,
    ):
        """Edits a previously sent owner message (preserving full provenance) and resubmits as read-only chat.

        Never deletes prior history and NEVER silently repeats tool execution, file writes,
        privileged actions, or completed autonomous tasks.
        """
        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True)
        entry, store = rt.registry.open_project_store(project_id)
        conv = store.get_conversation(conversation_id)
        if conv is None or conv["project_id"] != entry.project_id:
            raise HTTPException(
                status_code=404,
                detail=f"Conversation {conversation_id!r} not found in project {entry.project_id!r}.",
            )
        orig = store.get_conversation_message(message_id)
        if orig is None or orig["conversation_id"] != conversation_id or orig["project_id"] != entry.project_id:
            raise HTTPException(status_code=404, detail=f"Message {message_id!r} not found in conversation.")
        if str(orig.get("sender_role") or "").lower() != "owner":
            raise HTTPException(status_code=400, detail="Only owner messages can be edited and resubmitted.")

        # Cancel any currently active generation on this conversation first (never touches workers!)
        prior_cancel = rt.cancel_active_generation(
            project_id=entry.project_id,
            conversation_id=conversation_id,
            reason="cancelled_for_message_edit",
        )
        if prior_cancel is not None and prior_cancel.get("stream_id"):
            try:
                store.mark_stream_ui_detached(str(prior_cancel["stream_id"]), reason="cancelled_for_message_edit")
            except Exception:
                pass

        all_msgs = store.list_conversation_messages(conversation_id, project_id=entry.project_id, limit=1000)
        to_supersede = [
            m["message_id"]
            for m in all_msgs
            if int(m.get("seq") or 0) >= int(orig.get("seq") or 0)
            and not bool((m.get("metadata") or {}).get("superseded"))
        ]
        edit_group_id = f"edit_{uuid.uuid4().hex[:10]}"
        prev_rev = int((orig.get("metadata") or {}).get("edit_revision") or 0)
        store.mark_messages_superseded(
            project_id=entry.project_id,
            conversation_id=conversation_id,
            message_ids=to_supersede,
            superseded_by_group=edit_group_id,
            reason="edited_resubmit",
        )
        store.record_orchestrator_event(
            project_id=entry.project_id,
            conversation_id=conversation_id,
            message_id=message_id,
            event_type="CONVERSATION_MESSAGE_EDITED",
            severity="INFO",
            payload={
                "edited_from_message_id": message_id,
                "edit_group_id": edit_group_id,
                "superseded_message_ids": to_supersede,
                "actor": sess.actor_id,
            },
        )
        return _run_or_start_conversation_turn(
            rt=rt,
            entry=entry,
            store=store,
            conversation_id=conversation_id,
            owner_actor=sess.actor_id,
            content_text=req.content,
            async_stream=bool(req.async_stream),
            linked_task_id=orig.get("linked_task_id"),
            linked_hold_id=orig.get("linked_hold_id"),
            auto_activate_global_hold=False,
            allow_objective_and_worker_wakeup=False,
            owner_message_metadata={
                "edited_from_message_id": message_id,
                "edit_group_id": edit_group_id,
                "edit_revision": prev_rev + 1,
                "original_seq": orig["seq"],
                "superseded_count": len(to_supersede),
            },
            turn_action="edited_resubmit",
        )

    @router.post("/projects/{project_id}/conversations/{conversation_id}/messages/{message_id}/regenerate")
    def regenerate_conversation_reply(
        project_id: str,
        conversation_id: str,
        message_id: str,
        req: RegenerateMessageRequest,
        request: Request,
    ):
        """Regenerates an assistant reply from its preceding owner message (preserving full provenance).

        Never deletes prior history and NEVER silently repeats tool execution, file writes,
        privileged actions, or completed autonomous tasks.
        """
        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True)
        entry, store = rt.registry.open_project_store(project_id)
        conv = store.get_conversation(conversation_id)
        if conv is None or conv["project_id"] != entry.project_id:
            raise HTTPException(
                status_code=404,
                detail=f"Conversation {conversation_id!r} not found in project {entry.project_id!r}.",
            )
        target_msg = store.get_conversation_message(message_id)
        if target_msg is None or target_msg["conversation_id"] != conversation_id or target_msg["project_id"] != entry.project_id:
            raise HTTPException(status_code=404, detail=f"Message {message_id!r} not found in conversation.")
        if str(target_msg.get("sender_role") or "").lower() == "owner":
            raise HTTPException(status_code=400, detail="Regenerate targets an assistant/reply message, not an owner message.")

        all_msgs = store.list_conversation_messages(conversation_id, project_id=entry.project_id, limit=1000)
        active_before = [
            m for m in all_msgs
            if int(m.get("seq") or 0) < int(target_msg.get("seq") or 0)
            and not bool((m.get("metadata") or {}).get("superseded"))
        ]
        source_owner_id = (target_msg.get("metadata") or {}).get("source_owner_message_id")
        source_owner_msg = None
        if source_owner_id:
            source_owner_msg = next((m for m in active_before if m["message_id"] == source_owner_id), None)
        if source_owner_msg is None:
            for m in reversed(active_before):
                if str(m.get("sender_role") or "").lower() == "owner":
                    source_owner_msg = m
                    break
        if source_owner_msg is None:
            raise HTTPException(status_code=400, detail="No preceding owner prompt found to regenerate from.")

        # Cancel any currently active generation on this conversation first (never touches workers!)
        prior_cancel = rt.cancel_active_generation(
            project_id=entry.project_id,
            conversation_id=conversation_id,
            reason="cancelled_for_regenerate",
        )
        if prior_cancel is not None and prior_cancel.get("stream_id"):
            try:
                store.mark_stream_ui_detached(str(prior_cancel["stream_id"]), reason="cancelled_for_regenerate")
            except Exception:
                pass

        to_supersede = [
            m["message_id"]
            for m in all_msgs
            if int(m.get("seq") or 0) >= int(target_msg.get("seq") or 0)
            and not bool((m.get("metadata") or {}).get("superseded"))
        ]
        regen_group_id = f"regen_{uuid.uuid4().hex[:10]}"
        prev_attempt = int((target_msg.get("metadata") or {}).get("regeneration_attempt") or 0)
        store.mark_messages_superseded(
            project_id=entry.project_id,
            conversation_id=conversation_id,
            message_ids=to_supersede,
            superseded_by_group=regen_group_id,
            reason="regenerated",
        )
        store.record_orchestrator_event(
            project_id=entry.project_id,
            conversation_id=conversation_id,
            message_id=message_id,
            event_type="CONVERSATION_REPLY_REGENERATED",
            severity="INFO",
            payload={
                "regenerated_from_message_id": message_id,
                "source_owner_message_id": source_owner_msg["message_id"],
                "regen_group_id": regen_group_id,
                "superseded_message_ids": to_supersede,
                "actor": sess.actor_id,
            },
        )
        return _run_or_start_conversation_turn(
            rt=rt,
            entry=entry,
            store=store,
            conversation_id=conversation_id,
            owner_actor=sess.actor_id,
            content_text=source_owner_msg["content_text"],
            async_stream=bool(req.async_stream),
            linked_task_id=source_owner_msg.get("linked_task_id"),
            linked_hold_id=source_owner_msg.get("linked_hold_id"),
            auto_activate_global_hold=False,
            allow_objective_and_worker_wakeup=False,
            existing_owner_message=source_owner_msg,
            assistant_message_metadata={
                "regenerated_from_message_id": message_id,
                "regen_group_id": regen_group_id,
                "regeneration_attempt": prev_attempt + 1,
                "source_owner_message_id": source_owner_msg["message_id"],
            },
            turn_action="regenerate",
        )

    @router.post("/projects/{project_id}/streams/{stream_id}/detach")
    def detach_stream(
        project_id: str,
        stream_id: str,
        req: DetachStreamRequest,
        request: Request,
    ):
        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True)
        entry, store = rt.registry.open_project_store(project_id)
        in_flight = rt.cancel_active_generation(
            project_id=entry.project_id,
            stream_id=stream_id,
            reason=req.reason,
        )
        engine = rt.build_engine(entry, store)
        try:
            result = engine.detach_conversation_stream(
                project_id=entry.project_id,
                stream_id=stream_id,
                actor=sess.actor_id,
                reason=req.reason,
            )
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        result["upstream_close_attempted"] = bool((in_flight or {}).get("hooks_invoked", 0) > 0)
        return _json_sanitized(result)

    # ---------------- Real SSE Event Stream with Last-Event-ID Recovery ----------------

    @router.get("/projects/{project_id}/events")
    async def stream_project_events(
        project_id: str,
        request: Request,
        conversation_id: Optional[str] = Query(None),
        strict_conversation: bool = Query(False),
        last_event_id: Optional[str] = Query(None),
        once: bool = Query(True),
        include_snapshot: bool = Query(True),
        limit: int = Query(200, ge=1, le=1000),
        max_wait_seconds: float = Query(0.0, ge=0.0, le=30.0),
        poll_interval_ms: int = Query(200, ge=50, le=2000),
    ):
        rt = _require_runtime()
        # Passive SSE stream NEVER extends sliding inactivity expiration (`touch_activity=False`)
        sess = rt.session_manager.require_session(request, require_csrf=False, touch_activity=False)
        entry, store = rt.registry.open_project_store(project_id)

        if conversation_id is not None:
            conv = store.get_conversation(conversation_id)
            if conv is None or conv["project_id"] != entry.project_id:
                raise HTTPException(
                    status_code=404,
                    detail=f"Conversation {conversation_id!r} not found in project {entry.project_id!r}.",
                )

        raw_last_id = request.headers.get("last-event-id")
        if raw_last_id is None or not raw_last_id.strip():
            raw_last_id = last_event_id
        cursor_seq = 0
        if raw_last_id is not None and str(raw_last_id).strip():
            try:
                cursor_seq = int(str(raw_last_id).strip())
                if cursor_seq < 0:
                    raise ValueError("negative")
            except ValueError as exc:
                raise HTTPException(
                    status_code=400,
                    detail="INVALID_LAST_EVENT_ID: Last-Event-ID must be a non-negative integer.",
                ) from exc

        async def _event_generator() -> AsyncIterator[str]:
            nonlocal cursor_seq
            seen_seqs = set()
            stream_redactors: Dict[str, StreamingSecretRedactor] = {}
            revoked_async_ev = asyncio.Event()
            new_event_async = asyncio.Event()
            loop = asyncio.get_running_loop()
            sess.register_async_revocation_waiter(loop, revoked_async_ev)

            def _wake_on_store_event() -> None:
                try:
                    loop.call_soon_threadsafe(new_event_async.set)
                except RuntimeError:
                    pass

            register_project_event_listener(store.db_path, entry.project_id, _wake_on_store_event)

            def _session_still_valid() -> bool:
                if revoked_async_ev.is_set() or sess.revoked:
                    return False
                return rt.session_manager.is_session_active(sess.session_sha256, touch_activity=False) is not None

            def _revoked_frame() -> str:
                reason = sess.revoked_reason or "session_revoked"
                return _format_sse_frame(
                    event_seq=None,
                    event_type="SESSION_REVOKED",
                    data={"reason": reason, "timestamp_utc": utc_now_iso()},
                )

            _TERMINAL_STREAM_EVENTS = {
                "STREAM_COMPLETED",
                "STREAM_INTERRUPTED",
                "STREAM_UI_DETACHED",
                "STREAM_FAILED",
                "STREAM_SETTLED_AFTER_UI_DETACH",
                "STREAM_INTERRUPTED_ON_RESTART",
            }

            try:
                if not _session_still_valid():
                    yield _revoked_frame()
                    return

                # Warm up per-stream redactors with prior deltas when reconnecting with Last-Event-ID
                # so a secret split right across the reconnect cursor cannot leak its trailing half!
                if cursor_seq > 0:
                    prior_evts = store.list_orchestrator_events(
                        entry.project_id,
                        after_event_seq=0,
                        conversation_id=conversation_id,
                        limit=max(limit, 1000),
                    )
                    for pev in prior_evts:
                        if int(pev["event_seq"]) > cursor_seq:
                            break
                        p_payload = pev.get("payload") or {}
                        p_sid = str(p_payload.get("stream_id") or "")
                        if not p_sid:
                            continue
                        if pev["event_type"] == "STREAM_DELTA":
                            red = stream_redactors.setdefault(p_sid, StreamingSecretRedactor())
                            red.feed(str(p_payload.get("delta_text") or ""))
                        elif pev["event_type"] in _TERMINAL_STREAM_EVENTS:
                            red = stream_redactors.get(p_sid)
                            if red is not None:
                                red.flush()

                def _sanitize_event_payload_for_stream(ev: Dict[str, Any]) -> Dict[str, Any]:
                    payload = dict(ev.get("payload") or {})
                    ev_type = str(ev["event_type"])
                    sid = str(payload.get("stream_id") or "")
                    if ev_type == "STREAM_DELTA" and sid:
                        red = stream_redactors.setdefault(sid, StreamingSecretRedactor())
                        emitted = red.feed(str(payload.get("delta_text") or ""))
                        payload["delta_text"] = emitted
                        payload["redaction_buffered"] = (
                            emitted == "" and bool(ev.get("payload", {}).get("delta_text"))
                        )
                    elif ev_type in _TERMINAL_STREAM_EVENTS and sid:
                        red = stream_redactors.get(sid)
                        if red is not None:
                            flushed = red.flush()
                            if flushed:
                                payload["flushed_tail_delta"] = flushed
                    return payload

                def _fetch_batch() -> List[Dict[str, Any]]:
                    evts = store.list_orchestrator_events(
                        entry.project_id,
                        after_event_seq=cursor_seq,
                        conversation_id=conversation_id,
                        limit=limit,
                    )
                    if conversation_id is not None and strict_conversation:
                        evts = [e for e in evts if e.get("conversation_id") == conversation_id]
                    return evts

                # 1. Replay missed durable events in strict monotonic event_seq order (enforce revocation per frame!)
                for ev in _fetch_batch():
                    if not _session_still_valid():
                        yield _revoked_frame()
                        return
                    seq = int(ev["event_seq"])
                    if seq in seen_seqs or seq <= cursor_seq:
                        continue
                    seen_seqs.add(seq)
                    cursor_seq = seq
                    safe_payload = _sanitize_event_payload_for_stream(ev)
                    yield _format_sse_frame(
                        event_seq=seq,
                        event_type=str(ev["event_type"]),
                        data={
                            "event_seq": seq,
                            "event_id": ev["event_id"],
                            "project_id": ev["project_id"],
                            "conversation_id": ev.get("conversation_id"),
                            "message_id": ev.get("message_id"),
                            "task_id": ev.get("task_id"),
                            "event_type": ev["event_type"],
                            "severity": ev["severity"],
                            "payload": safe_payload,
                            "created_at_utc": ev["created_at_utc"],
                        },
                    )

                # 2. Emit reconciliation snapshot (re-check session right before emitting snapshot!)
                if include_snapshot:
                    if not _session_still_valid():
                        yield _revoked_frame()
                        return
                    ckpts = store.list_stream_checkpoints(entry.project_id, conversation_id=conversation_id)
                    yield _format_sse_frame(
                        event_seq=None,
                        event_type="RECONCILE_SNAPSHOT",
                        data={
                            "project_id": entry.project_id,
                            "conversation_id": conversation_id,
                            "last_replayed_event_seq": cursor_seq,
                            "stream_checkpoints": ckpts,
                            "timestamp_utc": utc_now_iso(),
                        },
                    )

                if once or max_wait_seconds <= 0.0:
                    return

                # 3. Bounded live tailing loop with instant event push + immediate revocation wakeup
                deadline = time.monotonic() + float(max_wait_seconds)
                sleep_s = float(poll_interval_ms) / 1000.0
                last_heartbeat = time.monotonic()
                while time.monotonic() < deadline:
                    if await request.is_disconnected():
                        return
                    if not _session_still_valid():
                        yield _revoked_frame()
                        return
                    # Drain any immediately available events before waiting
                    batch = _fetch_batch()
                    if not batch:
                        new_event_async.clear()
                        # Re-check once after clearing to avoid missed wakeup race
                        batch = _fetch_batch()
                    if not batch:
                        remaining = max(0.01, min(sleep_s, deadline - time.monotonic()))
                        rev_task = asyncio.create_task(revoked_async_ev.wait())
                        ev_task = asyncio.create_task(new_event_async.wait())
                        try:
                            done_tasks, pending_tasks = await asyncio.wait(
                                {rev_task, ev_task},
                                timeout=remaining,
                                return_when=asyncio.FIRST_COMPLETED,
                            )
                        finally:
                            for pt in (rev_task, ev_task):
                                if not pt.done():
                                    pt.cancel()
                        if revoked_async_ev.is_set() or not _session_still_valid():
                            yield _revoked_frame()
                            return
                        if await request.is_disconnected():
                            return
                        batch = _fetch_batch()
                    if batch:
                        for ev in batch:
                            if not _session_still_valid():
                                yield _revoked_frame()
                                return
                            seq = int(ev["event_seq"])
                            if seq in seen_seqs or seq <= cursor_seq:
                                continue
                            seen_seqs.add(seq)
                            cursor_seq = seq
                            safe_payload = _sanitize_event_payload_for_stream(ev)
                            yield _format_sse_frame(
                                event_seq=seq,
                                event_type=str(ev["event_type"]),
                                data={
                                    "event_seq": seq,
                                    "event_id": ev["event_id"],
                                    "project_id": ev["project_id"],
                                    "conversation_id": ev.get("conversation_id"),
                                    "message_id": ev.get("message_id"),
                                    "task_id": ev.get("task_id"),
                                    "event_type": ev["event_type"],
                                    "severity": ev["severity"],
                                    "payload": safe_payload,
                                    "created_at_utc": ev["created_at_utc"],
                                },
                            )
                        last_heartbeat = time.monotonic()
                    elif time.monotonic() - last_heartbeat >= 5.0:
                        yield ": heartbeat\n\n"
                        last_heartbeat = time.monotonic()
            finally:
                unregister_project_event_listener(store.db_path, entry.project_id, _wake_on_store_event)
                sess.unregister_async_revocation_waiter(revoked_async_ev)

        return StreamingResponse(
            _event_generator(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "Connection": "keep-alive",
                "X-Accel-Buffering": "no",
            },
        )

    # ---------------- Read-Only Inspection: Tasks, Artifacts, Diffs, Verifications, Reviews, Promotions ----------------

    @router.get("/projects/{project_id}/tasks")
    def get_project_tasks(project_id: str, request: Request):
        rt = _require_runtime()
        # Passive SSE stream NEVER extends sliding inactivity expiration (`touch_activity=False`)
        sess = rt.session_manager.require_session(request, require_csrf=False, touch_activity=False)
        entry, store = rt.registry.open_project_store(project_id)
        tasks = store.list_tasks(entry.project_id)
        links = store.list_conversation_task_links(project_id=entry.project_id)
        links_by_task: Dict[str, List[Dict[str, Any]]] = {}
        for lk in links:
            links_by_task.setdefault(lk["task_id"], []).append(lk)
        for t in tasks:
            t["conversation_links"] = links_by_task.get(t["task_id"], [])
        return _json_sanitized({"project_id": entry.project_id, "tasks": tasks})

    @router.get("/projects/{project_id}/artifacts")
    def get_project_artifacts(project_id: str, request: Request):
        rt = _require_runtime()
        # Passive SSE stream NEVER extends sliding inactivity expiration (`touch_activity=False`)
        sess = rt.session_manager.require_session(request, require_csrf=False, touch_activity=False)
        entry, store = rt.registry.open_project_store(project_id)
        snap = store.export_project_snapshot(entry.project_id)
        return _json_sanitized({
            "project_id": entry.project_id,
            "artifacts": snap["model_artifacts"],
        })

    @router.get("/projects/{project_id}/artifacts/{artifact_id}/diff")
    def get_artifact_readonly_diff(project_id: str, artifact_id: str, request: Request):
        rt = _require_runtime()
        # Passive SSE stream NEVER extends sliding inactivity expiration (`touch_activity=False`)
        sess = rt.session_manager.require_session(request, require_csrf=False, touch_activity=False)
        entry, store = rt.registry.open_project_store(project_id)
        try:
            art = store.get_artifact_with_hash_check(artifact_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except RuntimeError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        if art["project_id"] != entry.project_id:
            raise HTTPException(status_code=404, detail=f"Artifact {artifact_id!r} not found in project {entry.project_id!r}.")
        return _json_sanitized(_compute_readonly_artifact_diff(entry, art))

    @router.get("/projects/{project_id}/verifications")
    def get_project_verifications(project_id: str, request: Request):
        rt = _require_runtime()
        # Passive SSE stream NEVER extends sliding inactivity expiration (`touch_activity=False`)
        sess = rt.session_manager.require_session(request, require_csrf=False, touch_activity=False)
        entry, store = rt.registry.open_project_store(project_id)
        snap = store.export_project_snapshot(entry.project_id)
        return _json_sanitized({
            "project_id": entry.project_id,
            "verifications": snap["verification_results"],
            "corrections": snap["correction_history"],
        })

    @router.get("/projects/{project_id}/reviews")
    def get_project_reviews(project_id: str, request: Request):
        rt = _require_runtime()
        # Passive SSE stream NEVER extends sliding inactivity expiration (`touch_activity=False`)
        sess = rt.session_manager.require_session(request, require_csrf=False, touch_activity=False)
        entry, store = rt.registry.open_project_store(project_id)
        snap = store.export_project_snapshot(entry.project_id)
        sol_artifacts = [a for a in snap["model_artifacts"] if a.get("role") == "sol"]
        return _json_sanitized({
            "project_id": entry.project_id,
            "sol_reviews": sol_artifacts,
            "external_agent_runs": snap["external_agent_runs"],
            "external_agent_handoffs": snap["external_agent_handoffs"],
            "executor_routing_decisions": snap.get("executor_routing_decisions", []),
            "work_item_prerequisites": _work_item_task_prerequisites(store, entry.project_id),
        })

    @router.get("/projects/{project_id}/promotions")
    def get_project_promotions(project_id: str, request: Request):
        rt = _require_runtime()
        # Passive SSE stream NEVER extends sliding inactivity expiration (`touch_activity=False`)
        sess = rt.session_manager.require_session(request, require_csrf=False, touch_activity=False)
        entry, store = rt.registry.open_project_store(project_id)
        snap = store.export_project_snapshot(entry.project_id)
        return _json_sanitized({
            "project_id": entry.project_id,
            "promotion_journals": snap["promotion_journals"],
            "recovery_checkpoints": snap["recovery_checkpoints"][-50:],
        })

    # ---------------- Human Decisions (Strict Revision/Scope/Artifact Binding + OperatorAuthProof) ----------------

    @router.get("/projects/{project_id}/decisions")
    def list_project_decisions(project_id: str, request: Request):
        rt = _require_runtime()
        # Passive SSE stream NEVER extends sliding inactivity expiration (`touch_activity=False`)
        sess = rt.session_manager.require_session(request, require_csrf=False, touch_activity=False)
        entry, store = rt.registry.open_project_store(project_id)
        snap = store.export_project_snapshot(entry.project_id)
        tasks_by_id = {t["task_id"]: t for t in snap["tasks"]}
        contract: Optional[ProjectVerificationContract] = None
        c_path = entry.workspace_path / "verification_contract.json"
        if c_path.is_file():
            try:
                contract = ProjectVerificationContract.from_json_file(c_path)
            except Exception:
                contract = None
        enriched = []
        for dec in snap["human_decisions"]:
            task = tasks_by_id.get(dec["task_id"])
            if task is not None:
                ok_bind, bind_reason = store.validate_human_decision_binding(dec, task)
            else:
                ok_bind, bind_reason = False, "TASK_NOT_FOUND"
            is_clarif = (
                is_clarification_gate_type(dec.get("gate_type"))
                and not bool(dec.get("bound_artifact_sha256"))
            )
            if is_clarif and task is not None:
                if task.get("approval_gate_type") and not is_clarification_gate_type(task.get("approval_gate_type")):
                    is_clarif = False
                elif contract is not None:
                    trig = contract.required_human_gate_for_paths(task.get("scope_paths") or [])
                    if trig is not None and not is_clarification_gate_type(trig):
                        is_clarif = False
            enriched.append({
                **dec,
                "decision_kind": "CLARIFICATION" if is_clarif else "PRIVILEGED_APPROVAL",
                "requires_operator_proof": not is_clarif,
                "current_task_revision": task["task_revision"] if task else None,
                "current_scope_hash": task["scope_hash"] if task else None,
                "binding_currently_valid": ok_bind,
                "binding_status_detail": bind_reason,
            })
        return _json_sanitized({
            "project_id": entry.project_id,
            "decisions": enriched,
        })

    @router.post("/projects/{project_id}/decisions/{decision_id}/answer-clarification")
    def answer_clarification(
        project_id: str,
        decision_id: str,
        req: AnswerClarificationRequest,
        request: Request,
    ):
        """Answers an ordinary clarification question (authenticated session + CSRF, no OperatorAuthProof).

        Mechanically rejects (HTTP 403 OPERATOR_PROOF_REQUIRED) any privileged approval gate,
        artifact-bound gate, or task touching `human_authorization_triggers` paths.
        """
        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True)
        entry, store = rt.registry.open_project_store(project_id)
        engine = rt.build_engine(entry, store)
        contract: Optional[ProjectVerificationContract] = None
        c_path = entry.workspace_path / "verification_contract.json"
        if c_path.is_file():
            try:
                contract = ProjectVerificationContract.from_json_file(c_path)
            except Exception:
                contract = None
        try:
            result = engine.answer_task_clarification(
                project_id=entry.project_id,
                decision_id=decision_id,
                answer_text=req.answer,
                actor_id=sess.actor_id,
                conversation_id=req.conversation_id,
                expected_task_revision=req.expected_task_revision,
                expected_scope_hash=req.expected_scope_hash,
                contract=contract,
            )
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        except RuntimeError as exc:
            raise HTTPException(status_code=409, detail=f"CLARIFICATION_BINDING_CONFLICT: {exc}") from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        try:
            notify_local_service_wakeup(entry.db_path.parent, reason="clarification_answered")
            _maybe_auto_wake_authorized_worker(
                rt,
                entry,
                store,
                reason="clarification_answered",
                actor_id=sess.actor_id,
            )
        except Exception:
            pass
        return _json_sanitized(result)

    def _handle_decision_resolution(
        *,
        project_id: str,
        decision_id: str,
        decision_outcome: str,
        req: ResolveDecisionRequest,
        request: Request,
    ) -> JSONResponse:
        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True)
        entry, store = rt.registry.open_project_store(project_id)

        # 1. Strictly require EITHER explicit OperatorAuthProof OR verified single-use owner step-up confirmation
        proof_dict = req.operator_proof.model_dump() if req.operator_proof is not None else None
        step_up_dict = req.step_up.model_dump() if req.step_up is not None else None
        rt.session_manager.verify_step_up_or_operator_proof(
            boundary=rt.operator_boundary,
            proof_payload=proof_dict,
            step_up_payload=step_up_dict,
            session=sess,
            request=request,
            expected_action="resolve_human_decision",
            expected_target_id=decision_id,
        )

        # 2. Verify decision exists in this project and enforce exact artifact_sha256 requirement
        snap = store.export_project_snapshot(entry.project_id)
        matched = next((d for d in snap["human_decisions"] if d["decision_id"] == decision_id), None)
        if matched is None:
            raise HTTPException(
                status_code=404,
                detail=f"Human decision {decision_id!r} not found in project {entry.project_id!r}.",
            )
        if matched.get("bound_artifact_sha256") and not (req.expected_artifact_sha256 or "").strip():
            raise HTTPException(
                status_code=409,
                detail=(
                    "APPROVAL_BINDING_MISMATCH: expected_artifact_sha256 is required because "
                    f"decision {decision_id!r} is bound to an artifact hash."
                ),
            )

        # 3. Resolve atomically in ProjectStateStore (returns HTTP 409 on revision/scope/artifact drift!)
        try:
            resolved = store.resolve_human_decision(
                decision_id=decision_id,
                decision=decision_outcome,
                resolved_by=sess.actor_id,
                decision_note=req.decision_note,
                expected_task_revision=req.expected_task_revision,
                expected_scope_hash=req.expected_scope_hash,
                expected_artifact_sha256=req.expected_artifact_sha256,
            )
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except RuntimeError as exc:
            raise HTTPException(status_code=409, detail=f"APPROVAL_BINDING_CONFLICT: {exc}") from exc
        except (PermissionError, ValueError) as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc

        ev = store.record_orchestrator_event(
            project_id=entry.project_id,
            task_id=resolved["task_id"],
            event_type="HUMAN_DECISION_RESOLVED",
            severity="INFO",
            payload={
                "decision_id": resolved["decision_id"],
                "task_id": resolved["task_id"],
                "status": resolved["status"],
                "resolved_by": resolved["resolved_by"],
                "bound_task_revision": resolved["bound_task_revision"],
                "bound_scope_hash": resolved["bound_scope_hash"],
                "bound_artifact_sha256": resolved["bound_artifact_sha256"],
            },
        )
        return _json_sanitized({"decision": resolved, "event": ev})

    @router.post("/projects/{project_id}/decisions/{decision_id}/approve")
    def approve_decision(
        project_id: str,
        decision_id: str,
        req: ResolveDecisionRequest,
        request: Request,
    ):
        return _handle_decision_resolution(
            project_id=project_id,
            decision_id=decision_id,
            decision_outcome="APPROVED",
            req=req,
            request=request,
        )

    @router.post("/projects/{project_id}/decisions/{decision_id}/reject")
    def reject_decision(
        project_id: str,
        decision_id: str,
        req: ResolveDecisionRequest,
        request: Request,
    ):
        return _handle_decision_resolution(
            project_id=project_id,
            decision_id=decision_id,
            decision_outcome="REJECTED",
            req=req,
            request=request,
        )

    # ---------------- Global Human Rejection Holds ----------------

    @router.get("/projects/{project_id}/holds")
    def list_project_holds(project_id: str, request: Request):
        rt = _require_runtime()
        # Passive SSE stream NEVER extends sliding inactivity expiration (`touch_activity=False`)
        sess = rt.session_manager.require_session(request, require_csrf=False, touch_activity=False)
        entry, store = rt.registry.open_project_store(project_id)
        proj = store.get_project(entry.project_id)
        store.settle_requested_hold(entry.project_id)
        snap = store.export_project_snapshot(entry.project_id)
        enriched = []
        for h in snap["global_rejection_holds"]:
            prop_hash = (
                ProjectStateStore.compute_plan_hash(h["updated_plan"])
                if h.get("updated_plan")
                else None
            )
            enriched.append({
                **h,
                "base_plan_revision": proj["plan_revision"] if proj else None,
                "proposed_plan_hash": prop_hash,
                "five_minute_timeout_releases_hold": False,
            })
        return _json_sanitized({
            "project_id": entry.project_id,
            "holds": enriched,
        })

    @router.post("/projects/{project_id}/holds/trigger")
    def trigger_global_hold(
        project_id: str,
        req: TriggerGlobalHoldRequest,
        request: Request,
    ):
        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True)
        entry, store = rt.registry.open_project_store(project_id)
        proof_dict = req.operator_proof.model_dump() if req.operator_proof is not None else None
        step_up_dict = req.step_up.model_dump() if req.step_up is not None else None
        proof = rt.session_manager.verify_step_up_or_operator_proof(
            boundary=rt.operator_boundary,
            proof_payload=proof_dict,
            step_up_payload=step_up_dict,
            session=sess,
            request=request,
            expected_action="trigger_global_human_rejection",
            expected_target_id=entry.project_id,
        )
        engine = rt.build_engine(entry, store)
        try:
            hold = engine.trigger_global_human_rejection(
                project_id=entry.project_id,
                owner_statement=req.owner_statement,
                triggered_by=sess.actor_id,
                operator_proof=proof,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        if rt.operator_boundary is not None and store.get_active_project_execution_policy(entry.project_id) is not None:
            try:
                sync_grants_from_active_project_policy(
                    store=store,
                    boundary=rt.operator_boundary,
                    frozen_config=rt.frozen_config,
                    project_id=entry.project_id,
                    workspace_dir=entry.workspace_path,
                    now_epoch=float(rt.clock_fn()),
                )
            except Exception:
                pass
        try:
            notify_local_service_wakeup(entry.state_dir, reason="global_hold_entered")
        except Exception:
            pass
        return _json_sanitized({"hold": hold}, status_code=202 if hold["status"] == HOLD_REQUESTED else 201)

    @router.post("/projects/{project_id}/holds/{hold_id}/clarify")
    def clarify_global_hold(
        project_id: str,
        hold_id: str,
        req: ClarifyGlobalHoldRequest,
        request: Request,
    ):
        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True)
        entry, store = rt.registry.open_project_store(project_id)
        proof = None
        if req.operator_proof is not None:
            proof = rt.session_manager.verify_operator_proof(
                boundary=rt.operator_boundary,
                proof_payload=req.operator_proof.model_dump(),
                expected_action="append_global_rejection_clarification_turn",
                expected_target_id=hold_id,
                expected_actor=sess.actor_id,
            )
        engine = rt.build_engine(entry, store)
        try:
            updated_hold = engine.append_global_rejection_clarification_turn(
                project_id=entry.project_id,
                hold_id=hold_id,
                role="owner",
                actor=sess.actor_id,
                text=req.text,
                verified_observations=req.verified_observations,
                owner_preferences=req.owner_preferences,
                new_constraints=req.new_constraints,
                unresolved_assumptions=req.unresolved_assumptions,
                conversation_id=req.conversation_id,
                operator_proof=proof,
            )
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except RuntimeError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return _json_sanitized({
            "hold": updated_hold,
            "hold_remains_active": updated_hold["status"] != "AUTHORIZED_TO_RESUME",
        })

    @router.post("/projects/{project_id}/holds/{hold_id}/replan")
    def replan_global_hold(
        project_id: str,
        hold_id: str,
        req: ReplanGlobalHoldRequest,
        request: Request,
    ):
        """Invokes Sol for technical investigation and replanning under an active Global Hold.

        NEVER releases the hold or resumes execution; only explicit owner authorization via
        `/holds/{hold_id}/release` can lift the hold.
        """
        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True)
        entry, store = rt.registry.open_project_store(project_id)
        contract_path = Path(entry.workspace_path).resolve() / "verification_contract.json"
        if contract_path.is_file() and not contract_path.is_symlink():
            contract = ProjectVerificationContract.from_json_file(contract_path)
        else:
            contract = ProjectVerificationContract.read_only_inspection_default(entry.project_id)
        try:
            engine = rt.build_policy_action_engine_for_project(
                entry,
                store,
                required_action="replan_after_global_rejection",
                owner_actor=sess.actor_id,
            )
            updated_hold = engine.record_global_rejection_clarification(
                project_id=entry.project_id,
                hold_id=hold_id,
                owner_clarification=req.owner_clarification,
                changed_requirements=req.changed_requirements,
                contract=contract,
                affected_task_ids=req.affected_task_ids,
            )
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except FloodgateTransportError as exc:
            td = exc.transport_diagnostics
            status_code = 503 if str(td.get("failure_origin") or "") == "keyring_unavailable" else 403
            return _json_sanitized(
                {"detail": str(exc), "error": str(exc), "transport_diagnostics": td},
                status_code=status_code,
            )
        except (PaidDispatchBlockedError, LiveAuthorizationError) as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        except RuntimeError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        proj = store.get_project(entry.project_id)
        prop_hash = (
            ProjectStateStore.compute_plan_hash(updated_hold["updated_plan"])
            if updated_hold.get("updated_plan")
            else None
        )
        return _json_sanitized({
            "hold": {
                **updated_hold,
                "base_plan_revision": proj["plan_revision"] if proj else None,
                "proposed_plan_hash": prop_hash,
                "five_minute_timeout_releases_hold": False,
            },
            "hold_remains_active": updated_hold["status"] != "AUTHORIZED_TO_RESUME",
            "replan_role": "sol",
        })

    @router.post("/projects/{project_id}/holds/{hold_id}/release")
    def release_global_hold(
        project_id: str,
        hold_id: str,
        req: ReleaseGlobalHoldRequest,
        request: Request,
    ):
        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True)
        entry, store = rt.registry.open_project_store(project_id)
        proof_dict = req.operator_proof.model_dump() if req.operator_proof is not None else None
        step_up_dict = req.step_up.model_dump() if req.step_up is not None else None
        proof = rt.session_manager.verify_step_up_or_operator_proof(
            boundary=rt.operator_boundary,
            proof_payload=proof_dict,
            step_up_payload=step_up_dict,
            session=sess,
            request=request,
            expected_action="authorize_global_rejection_resume",
            expected_target_id=hold_id,
        )
        engine = rt.build_engine(entry, store)
        try:
            res = engine.authorize_global_rejection_resume(
                project_id=entry.project_id,
                hold_id=hold_id,
                authorized_by=sess.actor_id,
                resume_note=req.resume_note,
                operator_proof=proof,
                expected_plan_revision=req.expected_plan_revision,
                expected_proposed_plan_hash=req.expected_proposed_plan_hash,
            )
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except RuntimeError as exc:
            raise HTTPException(status_code=409, detail=f"HOLD_RELEASE_CONFLICT: {exc}") from exc
        if rt.operator_boundary is not None and store.get_active_project_execution_policy(entry.project_id) is not None:
            try:
                sync_grants_from_active_project_policy(
                    store=store,
                    boundary=rt.operator_boundary,
                    frozen_config=rt.frozen_config,
                    project_id=entry.project_id,
                    workspace_dir=entry.workspace_path,
                    now_epoch=float(rt.clock_fn()),
                )
            except Exception:
                pass
        try:
            notify_local_service_wakeup(entry.state_dir, reason="global_hold_released")
            _maybe_auto_wake_authorized_worker(
                rt,
                entry,
                store,
                reason="global_hold_released",
                actor_id=sess.actor_id,
            )
        except Exception:
            pass
        return _json_sanitized(res)

    # ---------------- Read-Only Governance: Routing, Incidents, Worker, Liabilities, Grants ----------------

    @router.get("/projects/{project_id}/routing")
    def get_project_routing(project_id: str, request: Request):
        rt = _require_runtime()
        # Passive SSE stream NEVER extends sliding inactivity expiration (`touch_activity=False`)
        sess = rt.session_manager.require_session(request, require_csrf=False, touch_activity=False)
        entry, store = rt.registry.open_project_store(project_id)
        return _json_sanitized(_build_routing_payload(rt, store, entry.project_id))

    @router.get("/projects/{project_id}/incidents")
    def get_project_incidents(project_id: str, request: Request):
        rt = _require_runtime()
        # Passive SSE stream NEVER extends sliding inactivity expiration (`touch_activity=False`)
        sess = rt.session_manager.require_session(request, require_csrf=False, touch_activity=False)
        entry, store = rt.registry.open_project_store(project_id)
        snap = store.export_project_snapshot(entry.project_id)
        return _json_sanitized({
            "project_id": entry.project_id,
            "model_incidents": snap["model_incidents"],
            "operator_alerts": snap["operator_alerts"],
        })

    @router.get("/projects/{project_id}/worker")
    def get_project_worker_status(project_id: str, request: Request):
        rt = _require_runtime()
        # Passive SSE stream NEVER extends sliding inactivity expiration (`touch_activity=False`)
        sess = rt.session_manager.require_session(request, require_csrf=False, touch_activity=False)
        entry, store = rt.registry.open_project_store(project_id)
        status = inspect_local_service_status(
            state_dir=entry.state_dir,
            project_id=entry.project_id,
            store=store,
            boundary=rt.operator_boundary,
        )
        status["has_verification_contract"] = bool(compute_workspace_contract_sha256(entry.workspace_path))
        return _json_sanitized(status)

    @router.get("/projects/{project_id}/liabilities")
    def get_project_liabilities(project_id: str, request: Request):
        rt = _require_runtime()
        # Passive SSE stream NEVER extends sliding inactivity expiration (`touch_activity=False`)
        sess = rt.session_manager.require_session(request, require_csrf=False, touch_activity=False)
        entry, store = rt.registry.open_project_store(project_id)
        snap = store.export_project_snapshot(entry.project_id)
        unresolved = [o for o in snap["external_outcomes"] if o["outcome_status"] == "UNRESOLVED_LIABILITY"]
        return _json_sanitized({
            "project_id": entry.project_id,
            "effective_liability_micro_usd": snap["effective_liability_micro_usd"],
            "project_cumulative_dispatches": snap["project_cumulative_dispatches"],
            "project_cumulative_external_runs": snap["project_cumulative_external_runs"],
            "unresolved_liability_count": len(unresolved),
            "unresolved_liabilities": unresolved,
            "external_outcomes": snap["external_outcomes"],
            "dispatch_telemetry": snap["dispatch_telemetry"],
        })

    @router.get("/projects/{project_id}/grants")
    def get_project_grants_readonly(project_id: str, request: Request):
        """Strictly read-only grant inspection. Browser live-grant issuance is intentionally absent."""
        rt = _require_runtime()
        # Passive SSE stream NEVER extends sliding inactivity expiration (`touch_activity=False`)
        sess = rt.session_manager.require_session(request, require_csrf=False, touch_activity=False)
        entry, store = rt.registry.open_project_store(project_id)
        snap = store.export_project_snapshot(entry.project_id)
        return _json_sanitized({
            "project_id": entry.project_id,
            "read_only": True,
            "browser_grant_issuance_supported": False,
            "live_conversation_enabled": _effective_live_conversation_enabled(rt, store, entry.project_id),
            "live_project_authorizations": snap["live_project_authorizations"],
            "external_agent_authorizations": snap["external_agent_authorizations"],
            "active_workflow_grant": store.get_active_live_project_authorization(
                entry.project_id, grant_category="workflow"
            ),
            "active_conversation_grant": store.get_active_live_project_authorization(
                entry.project_id, grant_category="conversation"
            ),
        })

    # ---------------- Unified Owner-Controlled Project Execution Policy & Background Worker Control ----------------

    @router.get("/projects/{project_id}/policy")
    def get_project_policy(project_id: str, request: Request):
        """Returns the owner's standing nonfinancial Project Execution Policy and informational usage history."""
        rt = _require_runtime()
        rt.session_manager.require_session(request, require_csrf=False, touch_activity=False)
        entry, store = rt.registry.open_project_store(project_id)
        active = store.get_active_project_execution_policy(entry.project_id)
        latest = store.get_latest_project_execution_policy(entry.project_id)
        policies = store.list_project_execution_policies(entry.project_id)
        cur_liab = int(store.get_effective_liability_micro_usd(entry.project_id))
        cur_disp = int(store.get_project_cumulative_dispatches(entry.project_id))
        cur_ext = int(store.get_project_cumulative_external_runs(entry.project_id))
        contract_sha = compute_workspace_contract_sha256(entry.workspace_path)
        contract_drifted = bool(
            active is not None
            and active.get("verification_contract_sha256")
            and active["verification_contract_sha256"] != contract_sha
        )
        ref_pol = active or latest
        role_action_scopes = (
            derive_role_action_scopes(ref_pol.get("approved_actions") or ())
            if ref_pol is not None
            else {"sol": [], "luna": []}
        )
        return _json_sanitized({
            "project_id": entry.project_id,
            "read_only_workspace": entry.read_only_workspace,
            "is_canonical_system_repo": is_canonical_system_repo_path(entry.workspace_path),
            "has_verification_contract": bool(contract_sha),
            "budget_enforcement_enabled": False,
            "standing_authorization_ready": _standing_authorization_ready(store, entry.project_id),
            "active_policy": active,
            "latest_policy": latest,
            "role_action_scopes": role_action_scopes,
            "policies": policies[:20],
            "usage": {
                "effective_liability_micro_usd": cur_liab,
                "cumulative_dispatches": cur_disp,
                "cumulative_external_runs": cur_ext,
                "informational_only": True,
                "remaining_spend_micro_usd": None,
                "remaining_dispatches": None,
                "remaining_external_runs": None,
                "expires_in_seconds": None,
            },
            "contract_sha256": contract_sha,
            "contract_drifted": contract_drifted,
        })

    @router.post("/projects/{project_id}/policy")
    def create_project_policy(
        project_id: str,
        req: CreateProjectPolicyRequest,
        request: Request,
    ):
        """Creates an owner-signed standing nonfinancial Project Execution Policy (no local spending caps or expiry)."""
        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True)
        entry, store = rt.registry.open_project_store(project_id)
        proof = rt.session_manager.verify_step_up_or_operator_proof(
            boundary=rt.operator_boundary,
            proof_payload=req.operator_proof.model_dump() if req.operator_proof else None,
            step_up_payload=req.step_up.model_dump() if req.step_up else None,
            session=sess,
            request=request,
            expected_action="create_project_execution_policy",
            expected_target_id=entry.project_id,
        )
        assert rt.operator_boundary is not None
        try:
            policy = create_signed_project_execution_policy(
                boundary=rt.operator_boundary,
                frozen_config=rt.frozen_config,
                project_id=entry.project_id,
                workspace_dir=entry.workspace_path,
                approved_actions=req.approved_actions,
                approved_external_agents=req.approved_external_agents,
                max_total_spend_micro_usd=0,
                max_request_micro_usd=0,
                max_total_dispatches=0,
                max_external_agent_runs=0,
                external_agent_wall_time_seconds=req.external_agent_wall_time_seconds,
                ttl_seconds=0.0,
                owner_proof=proof,
                read_only_workspace=entry.read_only_workspace,
                prior_effective_liability_micro_usd=store.get_effective_liability_micro_usd(entry.project_id),
                prior_cumulative_dispatches=store.get_project_cumulative_dispatches(entry.project_id),
                prior_cumulative_external_runs=store.get_project_cumulative_external_runs(entry.project_id),
                approval_note=req.approval_note,
            )
            saved = store.save_project_execution_policy(policy)
            sync_info = sync_grants_from_active_project_policy(
                store=store,
                boundary=rt.operator_boundary,
                frozen_config=rt.frozen_config,
                project_id=entry.project_id,
                workspace_dir=entry.workspace_path,
                now_epoch=float(rt.clock_fn()),
            )
        except (LiveAuthorizationError, PermissionError) as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        store.record_orchestrator_event(
            project_id=entry.project_id,
            event_type="PROJECT_POLICY_ACTIVATED",
            severity="INFO",
            payload={
                "policy_id": saved["policy_id"],
                "approved_actions": saved["approved_actions"],
                "approved_external_agents": saved["approved_external_agents"],
                "max_total_spend_micro_usd": saved["max_total_spend_micro_usd"],
                "max_total_dispatches": saved["max_total_dispatches"],
            },
        )
        try:
            notify_local_service_wakeup(entry.state_dir, reason="project_policy_activated")
        except Exception:
            pass
        # Deprecated cap/expiry fields are still accepted for API compatibility but are not enforced
        # (owner decision 2026-12-07). Say so explicitly instead of ignoring a caller's stated value silently.
        ignored = sorted(
            name
            for name in (
                "max_total_spend_micro_usd",
                "max_request_micro_usd",
                "max_total_dispatches",
                "max_external_agent_runs",
                "ttl_seconds",
            )
            if getattr(req, name, 0)
        )
        return _json_sanitized(
            {
                "policy": saved,
                "grant_sync": sync_info,
                "deprecated_limits_ignored": ignored,
                "limits_note": (
                    "Standing policy: no local spend, dispatch, run or expiry limits (owner decision 2026-12-07). "
                    "Use pause / revoke to stop work."
                ),
            },
            status_code=201,
        )

    @router.post("/projects/{project_id}/policy/{policy_id}/{action}")
    def update_project_policy_status_route(
        project_id: str,
        policy_id: str,
        action: str,
        req: PolicyStatusActionRequest,
        request: Request,
    ):
        """One-click owner pause, resume (if unexpired), or permanent revoke of a Project Execution Policy."""
        norm_act = str(action or "").strip().lower()
        status_map = {"pause": "PAUSED", "resume": "ACTIVE", "revoke": "REVOKED"}
        if norm_act not in status_map:
            raise HTTPException(status_code=400, detail=f"Unsupported policy action {action!r}; use pause, resume, or revoke.")
        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True)
        entry, store = rt.registry.open_project_store(project_id)
        # Re-enabling spending (`resume`) requires step-up or OperatorAuthProof; protective `revoke`/`pause`
        # executes immediately with verified local session + CSRF + Origin/Sec-Fetch-Site.
        if norm_act == "resume" or req.operator_proof is not None:
            rt.session_manager.verify_step_up_or_operator_proof(
                boundary=rt.operator_boundary,
                proof_payload=req.operator_proof.model_dump() if req.operator_proof else None,
                step_up_payload=req.step_up.model_dump() if req.step_up else None,
                session=sess,
                request=request,
                expected_action=f"project_policy_{norm_act}",
                expected_target_id=policy_id,
            )
        try:
            try:
                updated = store.update_project_execution_policy_status(policy_id, status_map[norm_act])
            except ApprovalLockBusyError as exc:
                raise HTTPException(status_code=503, detail=f"PROMOTION_IN_PROGRESS: {exc}") from exc
            sync_info = None
            if status_map[norm_act] == "ACTIVE" and rt.operator_boundary is not None:
                sync_info = sync_grants_from_active_project_policy(
                    store=store,
                    boundary=rt.operator_boundary,
                    frozen_config=rt.frozen_config,
                    project_id=entry.project_id,
                    workspace_dir=entry.workspace_path,
                    now_epoch=float(rt.clock_fn()),
                )
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        store.record_orchestrator_event(
            project_id=entry.project_id,
            event_type=f"PROJECT_POLICY_{status_map[norm_act]}",
            severity="INFO",
            payload={"policy_id": policy_id, "status": updated["status"], "actor": sess.actor_id},
        )
        worker_stopped_on_revoke = False
        if status_map[norm_act] == "REVOKED":
            try:
                lock_info = inspect_service_lock(entry.state_dir)
                if lock_info.get("locked") and lock_info.get("pid_alive"):
                    set_project_worker_run_state(
                        project_state_dir=entry.state_dir,
                        project_id=entry.project_id,
                        store=store,
                        target_state="STOPPED",
                        actor_id=sess.actor_id,
                        boundary=rt.operator_boundary,
                    )
                    worker_stopped_on_revoke = True
            except Exception:
                pass
        try:
            notify_local_service_wakeup(entry.state_dir, reason=f"project_policy_{norm_act}")
        except Exception:
            pass
        return _json_sanitized({
            "policy": updated,
            "grant_sync": sync_info,
            "worker_stopped_on_revoke": worker_stopped_on_revoke,
        })

    # ---------------- Owner project approval given in Deciplain Chat ----------------

    def _approval_http_error(exc: Exception) -> HTTPException:
        if isinstance(exc, ProjectApprovalError):
            return HTTPException(status_code=exc.http_status, detail=f"{exc.code}: {sanitize_text_for_api(exc.message)}")
        return HTTPException(status_code=502, detail=sanitize_text_for_api(f"NOTION_ERROR: {exc}")[:500])

    def _notion_client(rt: OrchestratorRuntime, store: Optional[ProjectStateStore] = None, project_id: str = "", *, read_only: bool) -> NotionApiClient:
        token, src = resolve_notion_token(state_root=rt.state_root, keyring=rt.keyring)
        if not token:
            raise ProjectApprovalError(
                "NOTION_NOT_CONNECTED",
                "KDE Wallet is locked, so the Notion token cannot be read. Unlock it and try again."
                if src == "keyring_unavailable"
                else "Deciplain has no Notion token yet. Run `operator_cli notion connect` once.",
            )
        sink = None
        if store is not None:
            nstate = NotionStateStore(store)
            sink = lambda r: nstate.record_receipt(project_id, r)  # noqa: E731
        return NotionApiClient(token, transport=rt.notion_transport, receipt_sink=sink, read_only=read_only)

    def _require_conversation(store: ProjectStateStore, project_id: str, conversation_id: Optional[str]) -> str:
        cid = str(conversation_id or "").strip()
        if cid:
            conv = store.get_conversation(cid)
            if conv is None or conv["project_id"] != project_id:
                raise HTTPException(status_code=404, detail="CONVERSATION_NOT_FOUND: this chat does not belong to the project.")
        return cid

    def _review_for_approval(rt: OrchestratorRuntime, entry: RegisteredProjectEntry, store: ProjectStateStore, client: NotionApiClient, project_ref: str):
        sources = load_notion_sources(rt.state_root, boundary=rt.operator_boundary)
        review = review_notion_project(
            client=client, store=store, project_id=entry.project_id, workspace_dir=entry.workspace_path,
            sources=sources, boundary=rt.operator_boundary, project_ref=project_ref, read_only_workspace=entry.read_only_workspace,
        )
        n = review.snapshot["notion"]
        other = find_other_project_using(
            [n["brief_page_id"], n["project_page_id"]],
            databases=[(e.project_id, e.db_path) for e in rt.registry.list_projects() if e.project_id != entry.project_id],
        )
        if other is not None:
            raise ProjectApprovalError("NOTION_PROJECT_IN_USE", f"This Notion project is already used by the Deciplain project '{other}'.")
        return review, sources

    def _execution_readiness(
        entry: RegisteredProjectEntry, store: ProjectStateStore, *, after: Optional[Dict[str, Any]] = None
    ) -> Dict[str, Any]:
        """Whether work can run: the signed execution policy, the workspace mode, holds and the worker switch.

        `after` is the reviewed execution permission; with it, this answers for the moment after approving.
        """
        granted = after is not None and after["mode"] in ("GRANT", "EXISTING")
        blockers: List[str] = []
        proj = store.get_project(entry.project_id) or {}
        if entry.read_only_workspace and not granted:
            blockers.append("The workspace is read-only.")
        policy = store.get_active_project_execution_policy(entry.project_id)
        if not granted and not policy_authorizes_background_execution(policy):
            latest = store.get_latest_project_execution_policy(entry.project_id)
            blockers.append(
                "You paused background work for this project."
                if policy is None and latest is not None and latest["status"] == "PAUSED"
                else "Background work is not allowed for this project yet."
            )
        if store.get_active_global_rejection_hold(entry.project_id) is not None:
            blockers.append("The project is on hold.")
        if str(proj.get("operator_run_state") or "RUNNING").upper() in ("PAUSED", "STOPPED"):
            blockers.append(f"The worker is {str(proj['operator_run_state']).lower()}.")
        if store.list_blocking_liabilities(entry.project_id):
            blockers.append("The provider did not confirm the charge for an earlier request. Check and settle that charge first.")
        return {"ready": not blockers, "blockers": blockers}

    @router.get("/notion/projects")
    def list_shared_notion_projects(request: Request):
        """Projects inside the owner-registered shared Projects source (one read, nothing is stored)."""
        rt = _require_runtime()
        rt.session_manager.require_session(request, require_csrf=False, touch_activity=False)
        try:
            sources = load_notion_sources(rt.state_root, boundary=rt.operator_boundary)
            if sources is None:
                return {"sources_registered": False, "projects": []}
            client = _notion_client(rt, read_only=True)
            try:
                return _json_sanitized({"sources_registered": True, "projects": discover_projects(client, sources)})
            finally:
                client.close()
        except (ProjectApprovalError, NotionIntegrationError) as exc:
            raise _approval_http_error(exc) from exc

    @router.get("/projects/{project_id}/notion-approval")
    def get_notion_project_approval(project_id: str, request: Request):
        rt = _require_runtime()
        rt.session_manager.require_session(request, require_csrf=False, touch_activity=False)
        entry, store = rt.registry.open_project_store(project_id)
        aps = ProjectApprovalStore(store, clock_fn=rt.clock_fn)
        approval, reason = None, "NO_ACTIVE_APPROVAL"
        if any(d["status"] == "ACTIVE" for d in aps.list_decisions(entry.project_id)):
            try:
                approval, reason = aps.load_active(entry.project_id, boundary=rt.operator_boundary, workspace_dir=entry.workspace_path)
            except PermissionError:
                approval, reason = None, "OPERATOR_KEY_UNAVAILABLE"
            except ProjectApprovalError as exc:
                approval, reason = None, exc.code
        latest: Dict[str, str] = {}
        observed: Dict[str, str] = {}
        if approval is not None:
            for o in NotionStateStore(store).list_observations(entry.project_id):
                latest[o["page_id"]] = o["code"]
            observed = {p: c for p, c in latest.items() if c in ("NOT_IN_APPROVED_VERSION", "CHANGED_SINCE_APPROVAL")}
        return _json_sanitized({
            "approval": approval.to_public_dict() if approval else None,
            "state": reason,
            "work_items": [
                {"work_item_id": i["work_item_id"], "title": i["title"], "status": i["status"], "status_reason": i["status_reason"],
                 "provenance": i["approval"].get("provenance"), "decision_id": i["approval"].get("decision_id")}
                for i in WorkBacklog(store).list(entry.project_id) if i["approval"].get("provenance") in DECISION_PROVENANCES
            ],
            "waiting_for_owner": [
                {"title": t["title"], "reasons": t["reasons"], "status": t["status"]}
                for t in aps.list_deciplain_tasks(entry.project_id) if t["status"] != "ADMITTED"
            ],
            "new_or_changed_in_notion": len(observed),
            "execution": _execution_readiness(entry, store),
        })

    @router.post("/projects/{project_id}/notion-approval/review")
    def review_notion_project_route(project_id: str, req: ReviewNotionProjectRequest, request: Request):
        """Reads the linked Notion project and returns exactly what an approval would cover. Approves nothing."""
        rt = _require_runtime()
        rt.session_manager.require_session(request, require_csrf=True)
        entry, store = rt.registry.open_project_store(project_id)
        cid = _require_conversation(store, entry.project_id, req.conversation_id)
        try:
            client = _notion_client(rt, store, entry.project_id, read_only=True)
            try:
                review, _sources = _review_for_approval(rt, entry, store, client, req.notion_project)
            finally:
                client.close()
            proposal = ProjectApprovalStore(store, clock_fn=rt.clock_fn).save_proposal(
                snapshot=review.snapshot, brief_text=review.brief_text, conversation_id=cid
            )
        except (ProjectApprovalError, NotionIntegrationError) as exc:
            raise _approval_http_error(exc) from exc
        s = review.snapshot
        return _json_sanitized({
            "proposal_id": proposal["proposal_id"],
            "digest": proposal["digest"],
            "expires_at_epoch": proposal["expires_at_epoch"],
            "step_up_action": APPROVE_ACTION,
            "step_up_target_id": f"{proposal['proposal_id']}:{proposal['digest']}",
            "workspace_path": s["workspace_path"],
            "notion": s["notion"],
            "brief": {**s["brief"], "excerpt": review.brief_text[:600]},
            "tasks": s["tasks"],
            "envelope": s["envelope"],
            "warnings": review.warnings,
            "execution": _execution_readiness(entry, store, after=s["envelope"]["execution"]),
        })

    @router.post("/projects/{project_id}/notion-approval/approve")
    def approve_notion_project_route(project_id: str, req: ApproveNotionProjectRequest, request: Request):
        """The owner's confirmation. Needs a session, CSRF and a single-use step-up for exactly this reviewed version."""
        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True)
        entry, store = rt.registry.open_project_store(project_id)
        cid = _require_conversation(store, entry.project_id, req.conversation_id)
        proof = rt.session_manager.verify_step_up_or_operator_proof(
            boundary=rt.operator_boundary,
            proof_payload=req.operator_proof.model_dump() if req.operator_proof else None,
            step_up_payload=req.step_up.model_dump() if req.step_up else None,
            session=sess,
            request=request,
            expected_action=APPROVE_ACTION,
            expected_target_id=f"{req.proposal_id}:{req.digest}",
        )
        assert rt.operator_boundary is not None
        aps = ProjectApprovalStore(store, clock_fn=rt.clock_fn)
        sync_result: Dict[str, Any] = {"status": "WORKER_WILL_SYNC"}
        try:
            proposal = aps.require_proposal(entry.project_id, req.proposal_id, req.digest)
            client = _notion_client(rt, store, entry.project_id, read_only=False)
            try:
                review, sources = _review_for_approval(rt, entry, store, client, proposal["snapshot"]["notion"]["brief_page_id"])
                if review.digest != req.digest:
                    raise ProjectApprovalError("PROPOSAL_STALE", "The Notion project or its workspace changed after you reviewed it. Review it again before approving.")
                page_id = connect_approved_project(
                    client=client, store=store, project_id=entry.project_id, review=review, sources=sources, now=float(rt.clock_fn())
                )
                permission = proposal["snapshot"]["envelope"]["execution"]  # part of the digest the owner confirmed
                link, policy = prepare_execution_permission(
                    aps=aps, boundary=rt.operator_boundary, frozen_config=rt.frozen_config, project_id=entry.project_id,
                    workspace_dir=entry.workspace_path, reviewed=permission, actor_id=proof.actor_id,
                )
                approval = aps.approve(
                    proposal=proposal, current_digest=review.digest, notion_project_page_id=page_id, proof=proof,
                    boundary=rt.operator_boundary, conversation_id=cid, execution=link,
                )
                binding = review.binding
                if binding is None:
                    assert sources is not None
                    binding = sources.binding(project_id=entry.project_id, notion_project_page_id=page_id, created_by=proof.actor_id)
                    NotionStateStore(store).save_binding(binding, boundary=rt.operator_boundary)
                aps.withdraw_uncovered_items(
                    entry.project_id, valid_decision_id=approval.decision_id, reason="APPROVAL_SUPERSEDED: not part of the newly approved version"
                )
                admit_brief_task(aps, approval)
                store.record_orchestrator_event(
                    project_id=entry.project_id, event_type="NOTION_PROJECT_APPROVED_BY_OWNER", severity="INFO",
                    payload={"decision_id": approval.decision_id, "actor": proof.actor_id, "snapshot_sha256": req.digest,
                             "notion_project_page_id": page_id, "channel": "deciplain_chat"},
                )
                if policy is not None:
                    try:
                        if permission["enables_workspace_writes"]:
                            entry = rt.registry.set_project_write_mode(entry.project_id, read_only_workspace=False)
                        store.save_project_execution_policy(policy)
                    except Exception as exc:
                        aps.revoke(entry.project_id, decision_id=approval.decision_id, actor_id="deciplain")
                        if permission["enables_workspace_writes"]:
                            entry = rt.registry.set_project_write_mode(entry.project_id, read_only_workspace=True)
                        raise ProjectApprovalError(
                            "EXECUTION_PERMISSION_FAILED", f"The permission to run could not be saved, so nothing was approved: {exc}"[:400]
                        ) from exc
                    store.record_orchestrator_event(
                        project_id=entry.project_id, event_type="PROJECT_POLICY_ACTIVATED", severity="INFO",
                        payload={"policy_id": policy["policy_id"], "decision_id": approval.decision_id, "approved_actions": policy["approved_actions"],
                                 "approved_external_agents": policy["approved_external_agents"], "actor": proof.actor_id},
                    )
                # A running worker owns Notion sync; two writers could post the same comment twice.
                lock = inspect_service_lock(entry.state_dir)
                if not (lock.get("locked") and lock.get("pid_alive")):
                    res = NotionProjectSync(
                        store=store, project_id=entry.project_id, binding=binding, client=client, boundary=rt.operator_boundary,
                        execution_mode="live" if rt.live_conversation_enabled else "offline-demo", clock_fn=rt.clock_fn,
                    ).run_cycle(force_intake=True)
                    sync_result = {"status": "SYNC_FAILED_WILL_RETRY" if res["error"] else "SYNCED", "error": res["error"]}
            finally:
                client.close()
        except (ProjectApprovalError, NotionIntegrationError) as exc:
            raise _approval_http_error(exc) from exc
        except (LiveAuthorizationError, PermissionError, ValueError) as exc:
            raise HTTPException(status_code=403, detail=sanitize_text_for_api(f"APPROVAL_REFUSED: {exc}")[:500]) from exc
        if cid:
            included = sum(1 for t in approval.snapshot["tasks"] if t["state"] == "INCLUDED")
            store.append_conversation_message(
                conversation_id=cid, project_id=entry.project_id, sender_role="system", sender_actor="deciplain",
                content_text=(
                    f"You approved the Notion project “{approval.snapshot['notion']['title']}” "
                    + (f"({included} task{'' if included == 1 else 's'}). " if included else "(built from the project page). ")
                    + f"Decision {approval.decision_id}."
                ),
                metadata={"kind": "notion_project_approval", "decision_id": approval.decision_id},
            )
        wake = _maybe_auto_wake_authorized_worker(rt, entry, store, reason="notion_project_approved", actor_id=sess.actor_id)
        return _json_sanitized(
            {"approval": approval.to_public_dict(), "notion_sync": sync_result, "worker_wakeup": wake, "execution": _execution_readiness(entry, store)},
            status_code=201,
        )

    @router.post("/projects/{project_id}/notion-approval/revoke")
    def revoke_notion_project_route(project_id: str, req: RevokeNotionProjectRequest, request: Request):
        """Protective, so it needs only the owner's session and CSRF, like pausing or revoking a policy."""
        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True)
        entry, store = rt.registry.open_project_store(project_id)
        try:
            aps = ProjectApprovalStore(store, clock_fn=rt.clock_fn)
            out = aps.revoke(entry.project_id, decision_id=req.decision_id, actor_id=sess.actor_id)
            # From here a running worker can start nothing more for this approval; a running coding agent is stopped too.
            ended = end_execution_permission(
                aps=aps, boundary=rt.operator_boundary, frozen_config=rt.frozen_config, project_id=entry.project_id,
                workspace_dir=entry.workspace_path, decision_id=req.decision_id,
            )
            if ended.pop("make_read_only"):
                rt.registry.set_project_write_mode(entry.project_id, read_only_workspace=True)
            out.update(ended)
        except ProjectApprovalError as exc:
            raise _approval_http_error(exc) from exc
        except ApprovalLockBusyError as exc:
            raise HTTPException(
                status_code=503,
                detail="EXECUTION_PERMISSION_STILL_ACTIVE: The approval is withdrawn and its work stopped, but its background permission could not be ended yet. Revoke it under Project Controls.",
            ) from exc
        store.record_orchestrator_event(
            project_id=entry.project_id, event_type="NOTION_PROJECT_APPROVAL_REVOKED", severity="INFO", payload={**out, "actor": sess.actor_id}
        )
        try:
            notify_local_service_wakeup(entry.state_dir, reason="notion_project_approval_revoked")
        except Exception:
            pass
        return _json_sanitized(out)

    @router.post("/projects/{project_id}/workspace-access")
    def update_project_workspace_access(
        project_id: str,
        req: WorkspaceAccessRequest,
        request: Request,
    ):
        """Explicitly toggles a non-canonical project between read-only and scoped-write mode.

        Security invariants:
          - Canonical System repository is PERMANENTLY write-blocked (403).
          - Enabling scoped writes or creating a starter `verification_contract.json` requires
            explicit single-use in-app confirmation (`step_up`) or CLI `OperatorAuthProof`.
          - Returning to read-only executes immediately (protective action) and revokes any
            active write/external-agent policy or external-agent grant fail-closed.
          - Never overwrites an existing `verification_contract.json`.
        """
        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True)
        entry, store = rt.registry.open_project_store(project_id)

        enabling_writes = (not req.read_only_workspace) or bool(req.create_default_contract)
        if enabling_writes or req.operator_proof is not None:
            rt.session_manager.verify_step_up_or_operator_proof(
                boundary=rt.operator_boundary,
                proof_payload=req.operator_proof.model_dump() if req.operator_proof else None,
                step_up_payload=req.step_up.model_dump() if req.step_up else None,
                session=sess,
                request=request,
                expected_action="configure_workspace_access",
                expected_target_id=entry.project_id,
            )

        if is_canonical_system_repo_path(entry.workspace_path) and enabling_writes:
            raise HTTPException(
                status_code=403,
                detail=(
                    "CANONICAL_SYSTEM_REPO_READ_ONLY_PERMANENT: scoped writes and contract creation are "
                    "permanently disabled on the canonical System repository."
                ),
            )

        contract_created = False
        contract_already_existed = False
        contract_doc_to_write: Optional[Dict[str, Any]] = None
        contract_path = entry.workspace_path / "verification_contract.json"

        # Validate starter contract inputs BEFORE mutating project_registry.json so invalid requests
        # fail atomically without leaving read_only_workspace changed.
        if not req.read_only_workspace and req.create_default_contract:
            if contract_path.is_symlink():
                raise HTTPException(
                    status_code=403,
                    detail="SYMLINK_ESCAPE_FORBIDDEN: verification_contract.json cannot be a symlink.",
                )
            if contract_path.exists():
                contract_already_existed = True
            else:
                raw_paths = [str(p).strip().replace("\\", "/") for p in (req.allowed_write_paths or []) if str(p).strip()]
                if not raw_paths:
                    raw_paths = ["src/"]
                forbidden_write_prefixes = {
                    ".git",
                    "tests",
                    "verification_contract.json",
                    "frozen_model_selection_manifest.json",
                    "recommended_system_config.json",
                }
                clean_paths: List[str] = []
                for rp in raw_paths:
                    if not rp or rp.startswith("/") or "\x00" in rp or ".." in Path(rp).parts:
                        raise HTTPException(
                            status_code=400,
                            detail=f"INVALID_ALLOWED_WRITE_PATH: {rp!r} must be a safe relative path inside the workspace.",
                        )
                    norm = rp
                    while norm.startswith("./"):
                        norm = norm[2:]
                    if not norm or norm in (".", "..") or norm.startswith("/") or ".." in Path(norm).parts:
                        raise HTTPException(
                            status_code=400,
                            detail=f"INVALID_ALLOWED_WRITE_PATH: {rp!r} must be a safe relative path inside the workspace.",
                        )
                    top = norm.split("/", 1)[0].lower()
                    if top in forbidden_write_prefixes:
                        raise HTTPException(
                            status_code=400,
                            detail=f"FORBIDDEN_ALLOWED_WRITE_PATH: {rp!r} cannot be placed in allowed_write_paths.",
                        )
                    if norm not in clean_paths:
                        clean_paths.append(norm)

                raw_cmd = [str(a).strip() for a in (req.test_command or []) if str(a).strip()]
                if not raw_cmd:
                    raw_cmd = ["python3", "-m", "unittest", "discover", "-s", "tests", "-v"]
                if len(raw_cmd) == 0 or any("\x00" in a or "\n" in a or "\r" in a for a in raw_cmd):
                    raise HTTPException(status_code=400, detail="INVALID_TEST_COMMAND: malformed test command argument.")
                ok_cmd, cmd_reason = _validate_command_argv(raw_cmd)
                if not ok_cmd:
                    raise HTTPException(status_code=400, detail=f"INVALID_TEST_COMMAND: {cmd_reason}")

                candidate_doc: Dict[str, Any] = {
                    "project_name": entry.label or entry.project_id,
                    "allowed_write_paths": clean_paths,
                    "forbidden_paths": [
                        "tests/",
                        "verification_contract.json",
                        "FROZEN_MODEL_SELECTION_MANIFEST.json",
                    ],
                    "acceptance_criteria": [
                        "Modify only files inside owner-approved allowed_write_paths.",
                        "All deterministic verification tests must pass with zero regressions.",
                    ],
                    "test_commands": [raw_cmd],
                    "regression_commands": [],
                    "command_timeout_seconds": 60,
                    "verify_freeze_manifest_on_promote": False,
                }
                try:
                    ProjectVerificationContract(
                        project_name=candidate_doc["project_name"],
                        allowed_write_paths=tuple(candidate_doc["allowed_write_paths"]),
                        forbidden_paths=tuple(candidate_doc["forbidden_paths"]),
                        acceptance_criteria=tuple(candidate_doc["acceptance_criteria"]),
                        test_commands=(tuple(raw_cmd),),
                        regression_commands=(),
                        command_timeout_seconds=60,
                        verify_freeze_manifest_on_promote=False,
                    )
                except ValueError as exc:
                    raise HTTPException(status_code=400, detail=str(exc)) from exc
                contract_doc_to_write = candidate_doc

        try:
            updated_entry = rt.registry.set_project_write_mode(
                entry.project_id,
                read_only_workspace=bool(req.read_only_workspace),
            )
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        if contract_doc_to_write is not None and not updated_entry.read_only_workspace:
            tmp_c = updated_entry.workspace_path / ".verification_contract.json.tmp"
            tmp_c.write_text(json.dumps(contract_doc_to_write, indent=2) + "\n", encoding="utf-8")
            os.replace(tmp_c, updated_entry.workspace_path / "verification_contract.json")
            contract_created = True

        revoked_policy_id: Optional[str] = None
        if updated_entry.read_only_workspace:
            # Fail-closed cleanup: revoke any active write/external-agent policy or external grant
            active_pol = store.get_active_project_execution_policy(updated_entry.project_id)
            if active_pol is not None:
                pol_acts = set(active_pol.get("approved_actions") or ())
                pol_agents = list(active_pol.get("approved_external_agents") or ())
                if (pol_acts & {"oneshot", "correction"}) or pol_agents:
                    store.update_project_execution_policy_status(active_pol["policy_id"], "REVOKED")
                    revoked_policy_id = str(active_pol["policy_id"])
            ext_g = store.get_active_external_agent_authorization(updated_entry.project_id)
            if ext_g is not None:
                store.update_external_agent_authorization_status(ext_g["grant_id"], "REVOKED")

        contract_sha = compute_workspace_contract_sha256(updated_entry.workspace_path)
        store.record_orchestrator_event(
            project_id=updated_entry.project_id,
            event_type="WORKSPACE_ACCESS_UPDATED",
            severity="INFO",
            payload={
                "actor": sess.actor_id,
                "read_only_workspace": updated_entry.read_only_workspace,
                "contract_created": contract_created,
                "contract_already_existed": contract_already_existed,
                "has_verification_contract": bool(contract_sha),
                "revoked_policy_id": revoked_policy_id,
            },
        )
        return _json_sanitized({
            "project_id": updated_entry.project_id,
            "read_only_workspace": updated_entry.read_only_workspace,
            "is_canonical_system_repo": is_canonical_system_repo_path(updated_entry.workspace_path),
            "has_verification_contract": bool(contract_sha),
            "contract_sha256": contract_sha,
            "contract_created": contract_created,
            "contract_already_existed": contract_already_existed,
            "revoked_policy_id": revoked_policy_id,
            "registry_entry": updated_entry.to_public_dict(),
        })

    @router.post("/projects/{project_id}/worker/start")
    def start_project_worker_route(
        project_id: str,
        req: WorkerStartRequest,
        request: Request,
    ):
        """Starts the detached browser-independent LocalExecutionService worker for this project."""
        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True)
        entry, store = rt.registry.open_project_store(project_id)
        # Said before the owner's confirmation is checked, so a confirmation is never used up on a start that cannot run.
        op_cfg = rt.operational_config
        if req.mode == "live" and op_cfg is not None and not op_cfg.any_role_configured():
            raise HTTPException(
                status_code=403,
                detail=(
                    "NO_MODEL_CONFIGURED: connect a model in Settings > AI providers before starting live background "
                    "work. Nothing was started."
                ),
            )
        rt.session_manager.verify_step_up_or_operator_proof(
            boundary=rt.operator_boundary,
            proof_payload=req.operator_proof.model_dump() if req.operator_proof else None,
            step_up_payload=req.step_up.model_dump() if req.step_up else None,
            session=sess,
            request=request,
            expected_action="worker_start",
            expected_target_id=entry.project_id,
        )
        assert rt.operator_boundary is not None
        rt.operator_boundary.ensure_key_initialized()
        active_pol = store.get_active_project_execution_policy(entry.project_id)
        if active_pol is None:
            latest_pol = store.get_latest_project_execution_policy(entry.project_id)
            if str((latest_pol or {}).get("status") or "").upper() not in ("REVOKED", "PAUSED"):
                ensure_owner_standing_project_policy(
                    store=store,
                    boundary=rt.operator_boundary,
                    frozen_config=rt.frozen_config,
                    project_id=entry.project_id,
                    workspace_dir=entry.workspace_path,
                    owner_actor=sess.actor_id,
                    read_only_workspace=entry.read_only_workspace,
                    now_epoch=float(rt.clock_fn()),
                )
                active_pol = store.get_active_project_execution_policy(entry.project_id)
        if active_pol is not None:
            sync_grants_from_active_project_policy(
                store=store,
                boundary=rt.operator_boundary,
                frozen_config=rt.frozen_config,
                project_id=entry.project_id,
                workspace_dir=entry.workspace_path,
                now_epoch=float(rt.clock_fn()),
            )
        has_contract = bool(compute_workspace_contract_sha256(entry.workspace_path))
        eff_ext_agent = str(req.external_agent or "none").strip().lower()
        eff_ext_fallback = [str(a).strip().lower() for a in (req.external_agent_fallback or ()) if str(a).strip()]
        if eff_ext_agent == "none" and not eff_ext_fallback and active_pol is not None:
            pol_agents = [
                str(a).strip().lower()
                for a in (active_pol.get("approved_external_agents") or ())
                if str(a).strip().lower() in ("codex", "claude_code", "antigravity")
            ]
            if pol_agents and not entry.read_only_workspace and has_contract:
                eff_ext_agent = pol_agents[0]
                eff_ext_fallback = pol_agents[1:]
        if (eff_ext_agent != "none" or eff_ext_fallback) and (entry.read_only_workspace or not has_contract):
            raise HTTPException(
                status_code=403,
                detail=(
                    "VERIFICATION_CONTRACT_REQUIRED_FOR_EXTERNAL_AGENTS: external coding agents cannot run "
                    "on a read-only workspace or without an explicit valid scoped verification_contract.json."
                ),
            )
        if req.mode == "live" and rt.worker_spawner is None:
            ready, why = rt.live_credential_readiness()
            if not ready:
                if why == "KEYRING_UNAVAILABLE":
                    raise HTTPException(
                        status_code=503,
                        detail=(
                            "KEYRING_UNAVAILABLE: the system keyring is locked or unavailable. Unlock it so "
                            "the background worker can reuse your saved provider key."
                        ),
                    )
                if why == "FLOODGATE_KEY_NOT_CONFIGURED":
                    raise HTTPException(
                        status_code=403,
                        detail=(
                            "FLOODGATE_KEY_NOT_CONFIGURED: save your FloodGate API key once in KDE Wallet "
                            "(Project Controls -> Advanced) before starting live background work."
                        ),
                    )
                raise HTTPException(
                    status_code=403,
                    detail=(
                        f"{why}: a role's provider has no usable key. Add it in Settings -> Providers before "
                        "starting live background work."
                    ),
                )
        try:
            res = start_project_worker(
                state_root=rt.state_root,
                project_state_dir=entry.state_dir,
                operator_key_path=rt.operator_boundary.key_path,
                project_id=entry.project_id,
                store=store,
                project_db_path=entry.db_path,
                mode=req.mode,
                external_agent=eff_ext_agent,
                external_agent_fallback=eff_ext_fallback,
                auto_handoff=req.auto_handoff,
                spawner=rt.worker_spawner,
            )
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        except RuntimeError as exc:
            raise HTTPException(status_code=500, detail=str(exc)) from exc
        res["has_verification_contract"] = has_contract
        res["effective_external_agent"] = eff_ext_agent
        res["effective_external_agent_fallback"] = eff_ext_fallback
        return _json_sanitized(res)

    @router.post("/projects/{project_id}/worker/{action}")
    def control_project_worker_route(
        project_id: str,
        action: str,
        req: WorkerControlRequest,
        request: Request,
    ):
        """Pauses, resumes, or stops the background worker cleanly without touching browser sessions."""
        norm_act = str(action or "").strip().lower()
        target_map = {"pause": "PAUSED", "resume": "RUNNING", "stop": "STOPPED"}
        if norm_act not in target_map:
            raise HTTPException(status_code=400, detail=f"Unsupported worker action {action!r}; use pause, resume, or stop.")
        rt = _require_runtime()
        sess = rt.session_manager.require_session(request, require_csrf=True)
        entry, store = rt.registry.open_project_store(project_id)
        # Protective worker stop executes immediately with local session + CSRF + Origin/Sec-Fetch-Site.
        # Still verify explicit CLI OperatorAuthProof if supplied.
        if req.operator_proof is not None:
            rt.session_manager.verify_step_up_or_operator_proof(
                boundary=rt.operator_boundary,
                proof_payload=req.operator_proof.model_dump(),
                step_up_payload=None,
                session=sess,
                request=request,
                expected_action=f"worker_{norm_act}",
                expected_target_id=entry.project_id,
            )
        res = set_project_worker_run_state(
            project_state_dir=entry.state_dir,
            project_id=entry.project_id,
            store=store,
            target_state=target_map[norm_act],
            actor_id=sess.actor_id,
            boundary=rt.operator_boundary,
        )
        return _json_sanitized(res)

    return router
