"""Loopback-Only Local Launcher for the Luna/Sol Orchestrator Backend (Phase 4B — Gap 2B).

Security invariants:
  - Strictly binds ONLY to loopback (`127.0.0.1` or `::1`); mechanically rejects `0.0.0.0`,
    `::`, or any LAN/non-loopback bind address.
  - Requires an explicit isolated `--state-root` (defaults to `~/.local/state/system_orchestrator`),
    rejecting historical/pilot directories.
  - Uses an isolated host-local POSIX 0600 operator key at `<state_root>/operator.key`
    (NEVER reuses Phase 3D pilot keys).
  - Prints a single-use short-TTL unlock token ONLY to the local terminal; never persists
    the raw unlock token to disk or returns it via any API endpoint.
  - Keeps live conversational FloodGate dispatch disabled by default (`live_conversation_enabled=False`).
"""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import signal
import socket
import struct
import sys
import threading
from typing import Any, Callable, Dict, Optional, Sequence, TextIO, Tuple

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.orchestrator_api import (
    OrchestratorRuntime,
    create_orchestrator_router,
    set_active_orchestrator_runtime,
)
from backend.orchestrator_security import (
    DEFAULT_MAX_SESSION_LIFETIME_SECONDS,
    DEFAULT_SESSION_TTL_SECONDS,
    assert_loopback_bind_host,
    _assert_not_protected_state_location,
)
from integration.project_store import DEFAULT_ORCHESTRATOR_STATE_ROOT
from backend.platform_support.locks import lock_fd, unlock_fd
from backend.platform_support.local_ipc import (
    PipeListener,
    current_user_id,
    named_pipes_available,
    peer_credentials,
    peer_credentials_available,
    pipe_name_for,
    pipe_request,
)
from backend.platform_support.processes import unlock_code_signal
from backend.platform_support.secrets import default_keyring
from backend.platform_support.file_security import ensure_private_dir


DEFAULT_ORCHESTRATOR_HOST = "127.0.0.1"
DEFAULT_ORCHESTRATOR_PORT = 8000
LAUNCHER_SOCKET_NAME = "launcher.sock"


def launcher_socket_path(state_root: Path, *, create: bool = False) -> Path:
    """`<state_root>/launcher.sock`, or a checked owner-only per-user folder when that path is longer than the system
    allows for a Unix socket (macOS: 103 bytes). Windows uses the state folder's named pipe instead."""
    from backend.platform_support.local_ipc import private_socket_path

    return private_socket_path(Path(state_root), LAUNCHER_SOCKET_NAME, create=create)
SERVER_LOCK_NAME = "server.lock"
SERVER_PID_NAME = "server.pid"


class ServerInstanceLockError(RuntimeError):
    """Raised when another orchestrator server already owns `<state_root>/server.lock`."""


class SingleServerInstanceLock:
    """Exclusive POSIX flock guard preventing duplicate server processes on the same `--state-root`."""

    def __init__(self, state_root: Path) -> None:
        self.state_root = state_root.resolve()
        self.lock_path = self.state_root / SERVER_LOCK_NAME
        self._fd: Optional[int] = None

    def acquire(self) -> None:
        ensure_private_dir(self.state_root)
        if self.lock_path.is_symlink():
            raise PermissionError("SYMLINK_ESCAPE_FORBIDDEN: server.lock cannot be a symlink.")
        fd = os.open(str(self.lock_path), os.O_CREAT | os.O_RDWR, 0o600)
        try:
            os.chmod(self.lock_path, 0o600)
        except OSError:
            pass
        try:
            lock_fd(fd, exclusive=True, blocking=False)
        except BlockingIOError as exc:
            os.close(fd)
            raise ServerInstanceLockError(
                f"SERVER_ALREADY_RUNNING: another orchestrator server holds {self.lock_path}."
            ) from exc
        self._fd = fd

    def release(self) -> None:
        if self._fd is not None:
            try:
                unlock_fd(self._fd)
            except OSError:
                pass
            try:
                os.close(self._fd)
            except OSError:
                pass
            self._fd = None


def _read_so_peercred(conn: socket.socket) -> Tuple[int, int, int]:
    """Reads the kernel's `(pid, uid, gid)` for the peer of an `AF_UNIX` connection (Linux: `SO_PEERCRED`)."""
    return peer_credentials(conn)


def send_launcher_ipc_request(
    socket_path: Path,
    payload: Dict[str, Any],
    *,
    timeout: float = 5.0,
) -> Dict[str, Any]:
    """Sends a single JSON-line IPC request to `<state_root>/launcher.sock` after validating ownership & mode.
    Windows: the same request over the state folder's owner-only named pipe, after checking the server's user."""
    sock_p = Path(socket_path)
    if named_pipes_available():
        return pipe_request(pipe_name_for(sock_p.parent), payload, timeout=float(timeout))
    if sock_p.is_symlink():
        raise PermissionError(f"SYMLINK_ESCAPE_FORBIDDEN: launcher socket cannot be a symlink ({sock_p}).")
    st = sock_p.stat()
    if st.st_uid != current_user_id():
        raise PermissionError(
            f"SOCKET_OWNER_MISMATCH: launcher socket uid={st.st_uid} does not match current uid={current_user_id()}."
        )
    if (st.st_mode & 0o077) != 0:
        raise PermissionError(
            f"SOCKET_PERMISSIONS_INSECURE: launcher socket mode {oct(st.st_mode & 0o777)} exposes group/other bits."
        )
    s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    s.settimeout(float(timeout))
    try:
        s.connect(str(sock_p))
        raw_req = (json.dumps(payload, separators=(",", ":")) + "\n").encode("utf-8")
        try:
            s.sendall(raw_req)
        except (BrokenPipeError, ConnectionResetError):
            pass  # the server refused this peer and closed before reading; its refusal is still waiting to be read
        chunks = []
        total = 0
        while total < 65536:
            try:
                part = s.recv(4096)
            except ConnectionResetError:
                break
            if not part:
                break
            chunks.append(part)
            total += len(part)
            if b"\n" in part:
                break
        line = b"".join(chunks).split(b"\n", 1)[0].decode("utf-8", errors="replace").strip()
        if not line:
            raise RuntimeError("IPC_EMPTY_RESPONSE: launcher socket closed without response.")
        parsed = json.loads(line)
        if not isinstance(parsed, dict):
            raise RuntimeError("IPC_MALFORMED_RESPONSE: expected JSON object.")
        return parsed
    finally:
        try:
            s.close()
        except OSError:
            pass


class LauncherIpcServer:
    """POSIX 0600 `AF_UNIX` + Linux `SO_PEERCRED` local IPC server for Trusted Device V2 & recovery."""

    def __init__(
        self,
        runtime: OrchestratorRuntime,
        *,
        bind_host: str = DEFAULT_ORCHESTRATOR_HOST,
        bind_port: int = DEFAULT_ORCHESTRATOR_PORT,
        expected_uid: Optional[int] = None,
        peer_uid_reader: Optional[Callable[[socket.socket], Tuple[int, int, int]]] = None,
    ) -> None:
        self.runtime = runtime
        self.bind_host = str(bind_host)
        self.bind_port = int(bind_port)
        self.expected_uid = int(expected_uid) if expected_uid is not None else current_user_id()
        self.peer_uid_reader = peer_uid_reader or _read_so_peercred
        self.socket_path = launcher_socket_path(self.runtime.state_root, create=not named_pipes_available())
        self.pipe_name = pipe_name_for(self.runtime.state_root)  # Windows transport
        self._pipe: Optional[PipeListener] = None
        self._sock: Optional[socket.socket] = None
        self._stop_event = threading.Event()
        self._thread: Optional[threading.Thread] = None

    def start(self) -> None:
        if named_pipes_available():
            self._pipe = PipeListener(self.pipe_name)  # refuses to start if anyone else holds the name
            self._stop_event.clear()
            self._thread = threading.Thread(target=self._serve_pipe_loop, name="orchestrator-launcher-ipc", daemon=True)
            self._thread.start()
            return
        if self.socket_path.is_symlink():
            raise PermissionError("SYMLINK_ESCAPE_FORBIDDEN: launcher.sock cannot be a symlink.")
        if self.socket_path.exists():
            self.socket_path.unlink()
        srv = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        # Atomic umask-protected 0600 bind (zero TOCTOU permission window before listen)
        old_umask = os.umask(0o177)
        try:
            srv.bind(str(self.socket_path))
            os.chmod(self.socket_path, 0o600)
        finally:
            os.umask(old_umask)
        srv.listen(16)
        srv.settimeout(0.25)
        self._sock = srv
        self._stop_event.clear()
        self._thread = threading.Thread(
            target=self._serve_loop,
            name="orchestrator-launcher-ipc",
            daemon=True,
        )
        self._thread.start()

    def stop(self) -> None:
        self._stop_event.set()
        if self._pipe is not None:
            if self._thread is not None:
                self._thread.join(timeout=2.0)
                self._thread = None
            self._pipe.close()
            self._pipe = None
            return
        if self._sock is not None:
            try:
                self._sock.close()
            except OSError:
                pass
            self._sock = None
        if self._thread is not None:
            self._thread.join(timeout=2.0)
            self._thread = None
        try:
            if self.socket_path.exists() and not self.socket_path.is_symlink():
                self.socket_path.unlink()
        except OSError:
            pass

    def _serve_loop(self) -> None:
        assert self._sock is not None
        while not self._stop_event.is_set():
            try:
                conn, _ = self._sock.accept()
            except socket.timeout:
                continue
            except OSError:
                break
            try:
                self._handle_conn(conn)
            except Exception:
                pass
            finally:
                try:
                    conn.close()
                except OSError:
                    pass

    def _serve_pipe_loop(self) -> None:
        assert self._pipe is not None
        while not self._stop_event.is_set():
            try:
                conn = self._pipe.accept(0.25)
            except OSError:
                break
            if conn is None:
                continue
            try:
                self._handle_pipe_conn(conn)
            except Exception:
                pass
            finally:
                conn.close()

    def _handle_pipe_conn(self, conn: Any) -> None:
        """Windows: the client's process must run as this user (full SID compared), as SO_PEERCRED's uid on Linux."""
        def reply(payload: Dict[str, Any]) -> None:
            try:
                conn.send_message(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
            except OSError:
                pass

        try:
            peer_pid, peer_uid = conn.peer()
        except Exception:
            reply({"ok": False, "error": "PEERCRED_UNAVAILABLE"})
            return
        if peer_uid != self.expected_uid:
            reply({"ok": False, "error": "PEER_UID_FORBIDDEN: peer user does not match server owner."})
            return
        try:
            req = json.loads(conn.recv_message(3.0).decode("utf-8", errors="replace"))
            if not isinstance(req, dict):
                raise ValueError("Expected JSON object.")
        except Exception as exc:
            reply({"ok": False, "error": f"INVALID_JSON: {exc}"})
            return
        reply(self._dispatch(req, peer_pid=peer_pid, peer_uid=peer_uid))

    def _handle_conn(self, conn: socket.socket) -> None:
        conn.settimeout(3.0)
        try:
            peer_pid, peer_uid, _peer_gid = self.peer_uid_reader(conn)
        except Exception:
            self._send_json(conn, {"ok": False, "error": "PEERCRED_UNAVAILABLE"})
            return
        if peer_uid != self.expected_uid:
            self._send_json(
                conn,
                {"ok": False, "error": "PEER_UID_FORBIDDEN: peer Linux UID does not match server owner UID."},
            )
            return

        chunks = []
        total = 0
        while total < 65536:
            part = conn.recv(4096)
            if not part:
                break
            chunks.append(part)
            total += len(part)
            if b"\n" in part:
                break
        raw_line = b"".join(chunks).split(b"\n", 1)[0].decode("utf-8", errors="replace").strip()
        if not raw_line:
            self._send_json(conn, {"ok": False, "error": "EMPTY_REQUEST"})
            return
        try:
            req = json.loads(raw_line)
            if not isinstance(req, dict):
                raise ValueError("Expected JSON object.")
        except Exception as exc:
            self._send_json(conn, {"ok": False, "error": f"INVALID_JSON: {exc}"})
            return

        resp = self._dispatch(req, peer_pid=peer_pid, peer_uid=peer_uid)
        self._send_json(conn, resp)

    @staticmethod
    def _send_json(conn: socket.socket, payload: Dict[str, Any]) -> None:
        try:
            conn.sendall((json.dumps(payload, separators=(",", ":")) + "\n").encode("utf-8"))
        except OSError:
            pass

    def _dispatch(self, req: Dict[str, Any], *, peer_pid: int, peer_uid: int) -> Dict[str, Any]:
        op = str(req.get("op") or "").strip()
        rt = self.runtime
        sm = rt.session_manager
        try:
            if op == "ping":
                return {
                    "ok": True,
                    "service": "luna-sol-orchestrator",
                    "pid": os.getpid(),
                    "peer_pid": peer_pid,
                    "bind_host": self.bind_host,
                    "bind_port": self.bind_port,
                    "state_root": str(rt.state_root),
                    "state_root_sha256": rt.state_root_hash,
                    "server_instance_id": rt.server_instance_id,
                    "backend_code_fingerprint": getattr(rt, "backend_code_fingerprint", None),
                    "live_conversation_enabled": rt.live_conversation_enabled,
                }
            if op == "enroll_begin":
                nonce_b64 = sm.begin_launcher_device_enroll(device_id=str(req.get("device_id") or ""))
                return {
                    "ok": True,
                    "nonce_b64": nonce_b64,
                    "state_root_sha256": rt.state_root_hash,
                    "ttl_seconds": sm.launcher_nonce_ttl_seconds,
                }
            if op == "enroll_complete":
                rec = sm.complete_launcher_device_enroll(
                    device_id=str(req.get("device_id") or ""),
                    device_label=str(req.get("device_label") or ""),
                    owner_actor=str(req.get("owner_actor") or sm.owner_actor),
                    linux_uid=peer_uid,
                    device_public_key_ed25519_b64=str(req.get("device_public_key_ed25519_b64") or ""),
                    nonce_b64=str(req.get("nonce_b64") or ""),
                    signature_b64=str(req.get("signature_b64") or ""),
                    enrollment_code_sha256=str(req.get("enrollment_code_sha256") or ""),
                    ttl_days=int(req.get("ttl_days") or 90),
                )
                return {
                    "ok": True,
                    "device": rec.to_public_summary(now=float(rt.clock_fn())),
                    "enrollment_expires_at_epoch": rec.enrollment_expires_at_epoch,
                }
            if op == "enroll_status":
                rec = rt.device_store.get_device(str(req.get("device_id") or ""))
                if rec is None:
                    return {"ok": True, "found": False, "status": "NOT_FOUND"}
                return {
                    "ok": True,
                    "found": True,
                    "status": rec.status,
                    "device": rec.to_public_summary(now=float(rt.clock_fn())),
                }
            if op == "enroll_cancel":
                cancelled, rec = rt.device_store.cancel_pending_enrollment(
                    str(req.get("device_id") or ""),
                    reason=str(req.get("reason") or "owner_cancelled"),
                )
                return {
                    "ok": True,
                    "cancelled": cancelled,
                    "status": rec.status if rec is not None else "NOT_FOUND",
                }
            if op == "arm_begin":
                nonce_b64 = sm.begin_launcher_arm(
                    device_id=str(req.get("device_id") or ""),
                    peer_uid=peer_uid,
                )
                return {
                    "ok": True,
                    "nonce_b64": nonce_b64,
                    "state_root_sha256": rt.state_root_hash,
                    "ttl_seconds": sm.launcher_nonce_ttl_seconds,
                }
            if op == "arm_complete":
                res = sm.complete_launcher_arm(
                    device_id=str(req.get("device_id") or ""),
                    peer_uid=peer_uid,
                    nonce_b64=str(req.get("nonce_b64") or ""),
                    signature_b64=str(req.get("signature_b64") or ""),
                )
                return res
            if op == "arm_auto_enroll":
                res = sm.arm_first_launch_auto_enrollment(
                    device_id=str(req.get("device_id") or ""),
                    device_label=str(req.get("device_label") or "Debian KDE Workstation"),
                    owner_actor=str(req.get("owner_actor") or sm.owner_actor),
                    expected_origin=str(req.get("expected_origin") or f"http://{self.bind_host}:{self.bind_port}"),
                    enrollment_code_sha256=str(req.get("enrollment_code_sha256") or ""),
                    ttl_seconds=float(req.get("ttl_seconds") or 60.0),
                )
                return {"ok": True, **res}
            if op == "notify_device_revoked":
                revoke_all = bool(req.get("revoke_all", False))
                if revoke_all:
                    cnt = sm.revoke_all_trusted_device_sessions(reason="device_revoked_all")
                else:
                    cnt = sm.revoke_sessions_for_device(
                        str(req.get("device_id") or ""),
                        reason="device_revoked",
                    )
                return {"ok": True, "revoked_sessions_count": cnt}
            if op == "issue_unlock_token":
                tok, exp = sm.issue_unlock_token(
                    owner_actor=str(req.get("owner_actor") or sm.owner_actor),
                )
                return {
                    "ok": True,
                    "unlock_token": tok,
                    "expires_at_epoch": exp,
                    "expires_at_utc": datetime.fromtimestamp(exp, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                }
            return {"ok": False, "error": f"UNKNOWN_IPC_OP: {op!r}"}
        except (PermissionError, ValueError, KeyError, RuntimeError) as exc:
            return {"ok": False, "error": str(exc)}


def create_orchestrator_runtime_from_state_root(
    state_root: str | Path = DEFAULT_ORCHESTRATOR_STATE_ROOT,
    *,
    owner_actor: str = "local_owner",
    unlock_ttl_seconds: float = 180.0,
    session_ttl_seconds: float = DEFAULT_SESSION_TTL_SECONDS,
    max_session_lifetime_seconds: float = DEFAULT_MAX_SESSION_LIFETIME_SECONDS,
    init_operator_key: bool = False,
    allow_testclient: bool = False,
    preflight_evidence_path: Optional[str | Path] = None,
    enable_live_conversation: bool = False,
    floodgate_api_key: Optional[str] = None,
    keyring: Optional[Any] = None,
) -> OrchestratorRuntime:
    """Initializes an isolated OrchestratorRuntime anchored strictly under `state_root`.

    Live conversational FloodGate dispatch remains DISABLED by default (`enable_live_conversation=False`).
    When explicitly opted in, fails closed unless BOTH signed fresh preflight evidence AND a non-empty
    FLOODGATE_API_KEY are present, and still requires an active per-project signed `conversation` grant
    before any outbound request can be sent.
    """
    raw_root = Path(state_root).expanduser()
    _assert_not_protected_state_location(raw_root)
    resolved_root = raw_root.resolve()
    resolved_root.mkdir(parents=True, exist_ok=True)
    try:
        os.chmod(resolved_root, 0o700)
    except OSError:
        pass

    from backend.orchestrator_security import OwnerSessionManager

    sess_mgr = OwnerSessionManager(
        owner_actor=owner_actor,
        unlock_ttl_seconds=unlock_ttl_seconds,
        session_ttl_seconds=session_ttl_seconds,
        max_session_lifetime_seconds=max_session_lifetime_seconds,
        allow_testclient=allow_testclient,
        state_root=resolved_root,
    )

    transport_factory = None
    live_enabled = False
    resolved_preflight: Optional[Path] = (
        Path(preflight_evidence_path).expanduser().resolve()
        if preflight_evidence_path is not None
        else None
    )

    from backend.kde_keyring import FreedesktopSecretServiceKeyring, resolve_floodgate_api_key

    resolved_keyring = keyring if keyring is not None else default_keyring()
    runtime = OrchestratorRuntime(
        state_root=resolved_root,
        session_manager=sess_mgr,
        live_conversation_enabled=False,
        allow_synthetic_offline_transport=False,
        preflight_evidence_path=resolved_preflight or (
            (resolved_root / "preflight_evidence.json")
            if (resolved_root / "preflight_evidence.json").is_file()
            else None
        ),
        allow_testclient=allow_testclient,
        owner_actor=owner_actor,
        keyring=resolved_keyring,
    )
    if init_operator_key and runtime.operator_boundary is not None:
        runtime.operator_boundary.ensure_key_initialized()

    op = runtime.operational_config
    if enable_live_conversation and op is not None and not op.uses_only_floodgate():
        # Roles on configured providers (integration/provider_transport.py): each request goes to the provider its
        # route is bound to; keys are read per provider when it is used. FloodGate's preflight applies only to
        # routes on FloodGate.
        if runtime.operator_boundary is None:
            raise PermissionError("LIVE_CONVERSATION_OPERATOR_KEY_REQUIRED: operator boundary is not configured.")
        runtime.transport_factory = lambda entry, store: runtime._build_live_transport(
            entry, store, action_label="live conversation")
        runtime.live_conversation_enabled = True
        return runtime
    if enable_live_conversation:
        if resolved_preflight is None or not resolved_preflight.is_file():
            raise PermissionError(
                "LIVE_CONVERSATION_PREFLIGHT_REQUIRED: --enable-live-conversation requires "
                "--preflight-evidence pointing to an existing signed FloodGate preflight JSON file."
            )
        if floodgate_api_key is not None:
            api_key = floodgate_api_key.strip()
        else:
            resolved_key, _src = resolve_floodgate_api_key(
                state_root=resolved_root,
                keyring=resolved_keyring,
                allow_env_fallback=True,
            )
            api_key = (resolved_key or "").strip()
        if not api_key:
            raise PermissionError(
                "LIVE_CONVERSATION_API_KEY_REQUIRED: --enable-live-conversation requires "
                "FLOODGATE_API_KEY to be set in the local environment."
            )
        if runtime.operator_boundary is None:
            raise PermissionError(
                "LIVE_CONVERSATION_OPERATOR_KEY_REQUIRED: operator boundary is not configured."
            )
        from integration.live_floodgate_transport import (
            LiveFloodgateWorkflowTransport,
            load_and_verify_preflight_evidence,
        )

        # Fail closed immediately at startup if preflight evidence is tampered or expired!
        load_and_verify_preflight_evidence(
            resolved_preflight,
            operator_boundary=runtime.operator_boundary,
            max_age_seconds=runtime.preflight_max_age_seconds,
        )

        def _live_transport_factory(entry: Any, store: Any) -> Any:
            return LiveFloodgateWorkflowTransport(
                project_id=entry.project_id,
                workspace_dir=entry.workspace_path,
                frozen_config=runtime.frozen_config,
                project_store=store,
                reservation_db_path=entry.db_path.parent / "live_reservations.db",
                operator_boundary=runtime.operator_boundary,
                api_key=api_key,
                preflight_evidence_path=resolved_preflight,
                require_fresh_preflight=True,
                preflight_max_age_seconds=runtime.preflight_max_age_seconds,
                auto_refresh_preflight=True,
            )

        transport_factory = _live_transport_factory
        live_enabled = True
        runtime.transport_factory = transport_factory
        runtime.live_conversation_enabled = live_enabled

    return runtime


def create_standalone_orchestrator_app(runtime: OrchestratorRuntime) -> FastAPI:
    """Creates a dedicated FastAPI app hosting ONLY the `/api/orchestrator` router."""
    app = FastAPI(
        title="Deciplain local API",
        description="Loopback-only local conversational orchestrator & governance backend",
        version="2.0.0",
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "http://127.0.0.1:5173",
            "http://localhost:5173",
            "http://127.0.0.1:8000",
            "http://localhost:8000",
        ],
        allow_credentials=True,
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type", "X-Orchestrator-CSRF", "Last-Event-ID"],
    )
    app.include_router(create_orchestrator_router(lambda: runtime))
    return app


BENCHMARK_ARCHIVE_MODES = ("auto", "on", "off")


def select_shared_app(benchmark_archive: str = "auto") -> Tuple[FastAPI, bool]:
    """Returns (app, benchmark_archive_mounted).

    The public product app (backend.product_app) is the default. The private
    benchmark web application (backend.app) is a superset that adds the read-only
    model archive; it is used only when it is present in this tree ("auto") or
    explicitly required ("on"). It is never part of the public export.
    """
    mode = str(benchmark_archive or "auto").strip().lower()
    if mode not in BENCHMARK_ARCHIVE_MODES:
        raise ValueError(f"Invalid benchmark archive mode {benchmark_archive!r}; expected one of {BENCHMARK_ARCHIVE_MODES}.")
    if mode != "off":
        try:
            from backend.app import app as private_benchmark_app
        except ModuleNotFoundError as exc:
            if mode == "on" or not str(getattr(exc, "name", "") or "").startswith(
                ("backend.app", "backend.service", "cli", "evaluator", "reports", "scenarios", "runner", "storage", "client")
            ):
                raise
        else:
            return private_benchmark_app, True
    from backend.product_app import app as product_app

    return product_app, False


def prepare_server_startup(
    *,
    host: str = DEFAULT_ORCHESTRATOR_HOST,
    port: int = DEFAULT_ORCHESTRATOR_PORT,
    state_root: str | Path = DEFAULT_ORCHESTRATOR_STATE_ROOT,
    owner_actor: str = "local_owner",
    unlock_ttl_seconds: float = 180.0,
    init_operator_key: bool = False,
    mount_on_shared_app: bool = True,
    benchmark_archive: str = "auto",
    preflight_evidence_path: Optional[str | Path] = None,
    enable_live_conversation: bool = False,
) -> Tuple[FastAPI, OrchestratorRuntime, str, float, str, int]:
    """Validates loopback bind host, builds isolated runtime, and mints a single-use terminal unlock token."""
    bind_host = assert_loopback_bind_host(host)
    bind_port = int(port)
    if bind_port < 1 or bind_port > 65535:
        raise ValueError(f"Invalid port {port}; must be 1..65535.")

    runtime = create_orchestrator_runtime_from_state_root(
        state_root=state_root,
        owner_actor=owner_actor,
        unlock_ttl_seconds=unlock_ttl_seconds,
        init_operator_key=init_operator_key,
        preflight_evidence_path=preflight_evidence_path,
        enable_live_conversation=enable_live_conversation,
    )
    unlock_token, expires_at = runtime.session_manager.issue_unlock_token(
        owner_actor=owner_actor,
        ttl_seconds=unlock_ttl_seconds,
    )
    if mount_on_shared_app:
        shared_app, archive_mounted = select_shared_app(benchmark_archive)
        set_active_orchestrator_runtime(runtime)
        runtime.benchmark_archive_mounted = archive_mounted
        target_app = shared_app
    else:
        target_app = create_standalone_orchestrator_app(runtime)
    return target_app, runtime, unlock_token, expires_at, bind_host, bind_port


def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Run the loopback-only Deciplain backend."
    )
    parser.add_argument(
        "--host",
        default=DEFAULT_ORCHESTRATOR_HOST,
        help="Loopback bind host ONLY (127.0.0.1 or ::1). Non-loopback binds are rejected.",
    )
    parser.add_argument(
        "--port",
        type=int,
        default=DEFAULT_ORCHESTRATOR_PORT,
        help="Local TCP port (default: 8000).",
    )
    parser.add_argument(
        "--state-root",
        default=str(DEFAULT_ORCHESTRATOR_STATE_ROOT),
        help="Explicit isolated state root directory (default: Windows %%LOCALAPPDATA%%\\Deciplain\\state; macOS ~/Library/Application Support/Deciplain/state; Linux an existing ~/.local/state/system_orchestrator, else $XDG_STATE_HOME/deciplain).",
    )
    parser.add_argument(
        "--owner-actor",
        default="local_owner",
        help="Human owner actor identifier for local sessions.",
    )
    parser.add_argument(
        "--unlock-ttl-seconds",
        type=float,
        default=180.0,
        help="Single-use terminal unlock token TTL in seconds (default: 180).",
    )
    parser.add_argument(
        "--init-operator-key",
        action="store_true",
        help="Initialize isolated 0600 operator.key under --state-root if absent.",
    )
    parser.add_argument(
        "--preflight-evidence",
        default=None,
        help="Optional local path to read-only signed FloodGate preflight evidence JSON.",
    )
    parser.add_argument(
        "--enable-live-conversation",
        action="store_true",
        help="Explicitly opt into live FloodGate Luna conversation (requires --preflight-evidence, FLOODGATE_API_KEY, and per-project signed conversation grant).",
    )
    parser.add_argument(
        "--standalone",
        action="store_true",
        help="Serve only /api/orchestrator instead of the full Deciplain web application.",
    )
    parser.add_argument(
        "--benchmark-archive",
        choices=BENCHMARK_ARCHIVE_MODES,
        default="auto",
        help="Private model archive screens: auto (mount only when the private benchmark app is present), on (require it), off (product app only).",
    )
    parser.add_argument(
        "--daemon-mode",
        action="store_true",
        help="Suppress printing single-use unlock tokens to stderr (used by KDE desktop launcher so logs contain zero secrets).",
    )
    return parser


def install_sigusr1_unlock_reissuer(
    runtime: OrchestratorRuntime,
    *,
    owner_actor: str = "local_owner",
    unlock_ttl_seconds: float = 180.0,
    stderr_stream: Optional[TextIO] = None,
) -> Callable[[], None]:
    """Installs a POSIX async-signal-safe SIGUSR1 handler that mints a fresh terminal unlock token.

    Allows the local OS owner to recover from an expired unlock token, explicit Lock, or expired
    session WITHOUT restarting the server process and WITHOUT adding any HTTP unlock-minting endpoint.
    Returns a cleanup callable that restores the previous SIGUSR1 handler and closes the self-pipe.
    """
    out = stderr_stream if stderr_stream is not None else sys.stderr
    read_fd, write_fd = os.pipe()
    os.set_blocking(write_fd, False)
    stop_event = threading.Event()

    def _watcher() -> None:
        try:
            while not stop_event.is_set():
                data = os.read(read_fd, 64)
                if not data:
                    break
                if stop_event.is_set():
                    break
                try:
                    tok, exp = runtime.session_manager.issue_unlock_token(
                        owner_actor=owner_actor,
                        ttl_seconds=unlock_ttl_seconds,
                    )
                    exp_iso = datetime.fromtimestamp(exp, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
                    out.write(
                        "\n--------------------------------------------------------------------\n"
                        "Fresh Single-Use Unlock Token Issued (SIGUSR1 — no restart needed)\n"
                        f"  Unlock token : {tok}\n"
                        f"  Token expires: {exp_iso} (SINGLE-USE — never persisted)\n"
                        "--------------------------------------------------------------------\n\n"
                    )
                    out.flush()
                except Exception as exc:
                    out.write(f"[orchestrator] Failed to issue fresh unlock token: {exc}\n")
                    out.flush()
        except OSError:
            pass
        finally:
            try:
                os.close(read_fd)
            except OSError:
                pass

    watcher_thread = threading.Thread(target=_watcher, name="sigusr1-unlock-reissuer", daemon=True)
    watcher_thread.start()

    prev_handler = signal.getsignal(signal.SIGUSR1)

    def _on_sigusr1(_signum: int, _frame: object) -> None:
        try:
            os.write(write_fd, b"1")
        except OSError:
            pass

    signal.signal(signal.SIGUSR1, _on_sigusr1)

    def _cleanup() -> None:
        stop_event.set()
        try:
            signal.signal(signal.SIGUSR1, prev_handler)
        except Exception:
            pass
        try:
            os.close(write_fd)
        except OSError:
            pass
        watcher_thread.join(timeout=1.0)

    return _cleanup


def main(argv: Optional[Sequence[str]] = None) -> int:
    args = build_arg_parser().parse_args(argv)
    target_app, runtime, unlock_token, expires_at, bind_host, bind_port = prepare_server_startup(
        host=args.host,
        port=args.port,
        state_root=args.state_root,
        owner_actor=args.owner_actor,
        unlock_ttl_seconds=args.unlock_ttl_seconds,
        init_operator_key=bool(args.init_operator_key or args.daemon_mode),
        mount_on_shared_app=not args.standalone,
        benchmark_archive=args.benchmark_archive,
        preflight_evidence_path=args.preflight_evidence,
        enable_live_conversation=args.enable_live_conversation,
    )
    server_lock = SingleServerInstanceLock(runtime.state_root)
    try:
        server_lock.acquire()
    except (ServerInstanceLockError, PermissionError) as exc:
        sys.stderr.write(f"[orchestrator] Refusing to start: {exc}\n")
        sys.stderr.flush()
        return 1

    # An installation that ran on the owner's frozen model selection gets its own operational configuration once
    # (integration/runtime_config.py): same models and endpoints, benchmark files untouched, undo = delete one file.
    if args.daemon_mode and runtime.operator_boundary is not None:
        from integration.runtime_config import migrate_legacy_installation

        try:
            mig = migrate_legacy_installation(runtime.state_root, boundary=runtime.operator_boundary)
            if mig.get("migrated"):
                sys.stderr.write("[orchestrator] Operational intelligence configuration created from the frozen selection.\n")
        except Exception as exc:  # never blocks startup; the runtime keeps reading the frozen selection read-only
            sys.stderr.write(f"[orchestrator] Configuration migration skipped: {type(exc).__name__}\n")
        runtime.reload_operational_config()

    # In daemon-mode, never emit raw unlock tokens to stdout/stderr/log files (burn startup token)
    if args.daemon_mode:
        with runtime.session_manager._lock:
            runtime.session_manager._unlock_tokens.clear()

    ipc_server = LauncherIpcServer(runtime, bind_host=bind_host, bind_port=bind_port)
    pid_path = runtime.state_root / SERVER_PID_NAME
    cleanup_sigusr1: Optional[Callable[[], None]] = None
    cleaned_up = {"done": False}

    def _cleanup_once() -> None:
        if cleaned_up["done"]:
            return
        cleaned_up["done"] = True
        # Cleanly close active SSE connections & IPC WITHOUT touching autonomous LocalExecutionService workers
        runtime.session_manager.shutdown_all_sessions()
        if cleanup_sigusr1 is not None:
            cleanup_sigusr1()
        ipc_server.stop()
        try:
            if pid_path.exists() and not pid_path.is_symlink():
                pid_path.unlink()
        except OSError:
            pass
        server_lock.release()

    try:
        if peer_credentials_available() or named_pipes_available():
            ipc_server.start()
        else:  # the one-click pairing needs the peer's identity; without it, sign in with a one-time code
            sys.stderr.write("[orchestrator] Launcher pairing is off on this system: the peer of a local socket cannot be identified.\n")
        try:
            pid_path.write_text(f"{os.getpid()}\n", encoding="utf-8")
            os.chmod(pid_path, 0o600)
        except OSError:
            pass

        if unlock_code_signal() is None:  # no signals here; `operator_cli session issue-unlock` gives a code
            cleanup_sigusr1 = lambda: None  # noqa: E731
        elif not args.daemon_mode:
            cleanup_sigusr1 = install_sigusr1_unlock_reissuer(
                runtime,
                owner_actor=args.owner_actor,
                unlock_ttl_seconds=args.unlock_ttl_seconds,
            )
        else:
            # In daemon-mode, never leave Linux's default SIGUSR1 terminate disposition active:
            # safely ignore SIGUSR1 so an accidental `kill -USR1` cannot kill the desktop daemon.
            prev_usr1 = signal.getsignal(signal.SIGUSR1)
            signal.signal(signal.SIGUSR1, signal.SIG_IGN)

            def _restore_usr1() -> None:
                try:
                    signal.signal(signal.SIGUSR1, prev_usr1)
                except Exception:
                    pass

            cleanup_sigusr1 = _restore_usr1

        live_chat_label = (
            "ENABLED (opt-in; requires per-project signed conversation grant & fresh preflight)"
            if runtime.live_conversation_enabled
            else "DISABLED (default fail-closed)"
        )
        if args.daemon_mode:
            sys.stderr.write(
                f"[orchestrator] Deciplain server started (loopback-only http://{bind_host}:{bind_port}, "
                f"state_root={runtime.state_root}, live_chat={'ENABLED' if runtime.live_conversation_enabled else 'DISABLED'}, mode=daemon, zero secrets logged)\n"
            )
            sys.stderr.flush()
        else:
            exp_iso = datetime.fromtimestamp(expires_at, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
            sys.stderr.write(
                "\n====================================================================\n"
                "Deciplain Backend (LOOPBACK-ONLY)\n"
                f"  Bind address : http://{bind_host}:{bind_port}\n"
                f"  State root   : {runtime.state_root}\n"
                f"  Launcher IPC : {ipc_server.pipe_name if named_pipes_available() else ipc_server.socket_path} "
                f"({'owner-only named pipe, peer SID checked' if named_pipes_available() else 'mode 0600, peer credentials checked'})\n"
                f"  Live chat    : {live_chat_label}\n"
                f"  Unlock token : {unlock_token}\n"
                f"  Token expires: {exp_iso} (SINGLE-USE — never persisted)\n"
                + (f"  Re-issue cmd : kill -USR1 $(cat {pid_path})\n" if unlock_code_signal() is not None
                   else "  Re-issue cmd : python -m integration.operator_cli session issue-unlock\n")
                + "====================================================================\n\n"
            )
            sys.stderr.flush()

        import uvicorn

        class _GracefulOrchestratorServer(uvicorn.Server):
            async def shutdown(self, sockets: Any = None) -> None:
                # Wake all live SSE streams immediately before uvicorn drains connections
                runtime.session_manager.shutdown_all_sessions()
                try:
                    await super().shutdown(sockets=sockets)
                finally:
                    # Clean up launcher.sock, server.pid, and server.lock BEFORE uvicorn re-raises SIGTERM
                    _cleanup_once()

        uv_config = uvicorn.Config(
            target_app,
            host=bind_host,
            port=bind_port,
            log_level="info",
            timeout_graceful_shutdown=2,
        )
        _GracefulOrchestratorServer(uv_config).run()
    finally:
        _cleanup_once()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

