"""Hardened Local Debian KDE Desktop Launcher for Deciplain Orchestrator (Phase 4B — Trusted Device V2).

Security invariants:
  - Strictly loopback-only (`127.0.0.1` or `::1`); fails safely on occupied ports, unexpected
    services, invalid/stale PID files, or socket/identity mismatches.
  - Authenticates to `<state_root>/launcher.sock` (`0600`, `SO_PEERCRED`) using an Ed25519
    private key stored ONLY in KDE Wallet (`org.freedesktop.secrets`).
  - Arms a 15-second single-use challenge bound to an enrolled browser-profile P-256 key.
    Zero secrets are transmitted in URLs, `#fragments`, CLI `argv`, environment variables,
    logs, or plaintext files.
  - Launches Chrome strictly as a dedicated extension-free app profile
    (`--app=http://127.0.0.1:<port> --user-data-dir=<state_root>/browser_profile`) with ZERO
    `--remote-debugging-port` flags.
  - Fails closed if KDE Wallet is unavailable (never creates plaintext fallback keys), opening
    the app cleanly into manual UnlockScreen.
  - Starting, locking, or stopping the UI server NEVER starts, stops, pauses, or authorizes
    autonomous `LocalExecutionService` workers.
"""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import shutil
import signal
import socket
import subprocess
import sys
import time
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple
import urllib.error
import urllib.request

from backend.kde_keyring import (
    DeviceKeyringBackend,
    FreedesktopSecretServiceKeyring,
    KeyringUnavailableError,
)
from backend.orchestrator_security import (
    _assert_not_protected_state_location,
    assert_loopback_bind_host,
    build_device_enroll_transcript,
    build_handoff_arm_transcript,
    generate_ed25519_keypair,
    sign_ed25519,
)
from backend.orchestrator_api import compute_backend_code_fingerprint
from backend.orchestrator_server import (
    DEFAULT_ORCHESTRATOR_HOST,
    DEFAULT_ORCHESTRATOR_PORT,
    LAUNCHER_SOCKET_NAME,
    launcher_socket_path,
    SERVER_PID_NAME,
    send_launcher_ipc_request,
)
from backend.trusted_device_store import TrustedDeviceStore, state_root_sha256
from integration.project_store import DEFAULT_ORCHESTRATOR_STATE_ROOT
from backend.platform_support.processes import detached_popen_kwargs
from backend.platform_support.processes import pid_alive_same_user, terminate_process
from backend.platform_support import LINUX, host_platform, is_posix
from backend.platform_support import desktop as platform_desktop
from backend import desktop_window
from backend.platform_support.local_ipc import current_user_id, named_pipes_available
from backend.platform_support.secrets import default_keyring
from backend.platform_support.file_security import ensure_private_dir


CHROME_APP_CLASS = "luna-sol-orchestrator"
DESKTOP_ENTRY_FILENAME = "luna-sol-orchestrator.desktop"
DESKTOP_ICON_NAME = "deciplain"
DESKTOP_ICON_SIZES = (16, 24, 32, 48, 64, 128, 256, 512)
BROWSER_PROFILE_DIRNAME = "browser_profile"


class ServerIdentityError(RuntimeError):
    """Raised when the target port, socket, or PID does not match the expected Deciplain server."""


def _is_pid_alive_same_uid(pid: int) -> bool:
    return pid_alive_same_user(pid)


def _is_tcp_port_listening(host: str, port: int, *, timeout: float = 0.4) -> bool:
    family = socket.AF_INET6 if ":" in host else socket.AF_INET
    s = socket.socket(family, socket.SOCK_STREAM)
    s.settimeout(timeout)
    try:
        s.connect((host, int(port)))
        return True
    except OSError:
        return False
    finally:
        try:
            s.close()
        except OSError:
            pass


def _fetch_http_server_identity(host: str, port: int, *, timeout: float = 2.0) -> Optional[Dict[str, Any]]:
    host_fmt = f"[{host}]" if ":" in host else host
    url = f"http://{host_fmt}:{int(port)}/api/orchestrator/server-identity"
    req = urllib.request.Request(url, method="GET", headers={"Accept": "application/json"})
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        with opener.open(req, timeout=timeout) as resp:
            if resp.status != 200:
                return None
            data = json.loads(resp.read(16384).decode("utf-8", errors="replace"))
            return data if isinstance(data, dict) else None
    except (urllib.error.URLError, OSError, ValueError):
        return None


def verify_running_server_identity(
    state_root: Path,
    host: str,
    port: int,
    *,
    timeout: float = 2.0,
) -> Optional[Dict[str, Any]]:
    """Verifies BOTH `<state_root>/launcher.sock` AND `http://<host>:<port>/api/orchestrator/server-identity`.

    Returns the verified identity dict if our exact Deciplain server is running on `(state_root, host, port)`.
    Returns `None` ONLY when neither the socket is live nor the TCP port is occupied.
    Raises `ServerIdentityError` immediately on occupied ports, unexpected services, socket ownership/mode
    failures, or server_instance_id / state_root_sha256 mismatches!
    """
    bind_host = assert_loopback_bind_host(host)
    bind_port = int(port)
    resolved_root = state_root.expanduser().resolve()
    _assert_not_protected_state_location(resolved_root)
    expected_root_hash = state_root_sha256(resolved_root)
    sock_path = launcher_socket_path(resolved_root)

    ipc_ping: Optional[Dict[str, Any]] = None
    if sock_path.exists() or sock_path.is_symlink() or named_pipes_available():  # Windows: the owner-only pipe
        try:
            ipc_ping = send_launcher_ipc_request(sock_path, {"op": "ping"}, timeout=timeout)
        except PermissionError as exc:
            raise ServerIdentityError(f"SOCKET_SECURITY_FAILURE: {exc}") from exc
        except OSError:
            # Stale dead socket file — verify whether TCP port is unexpectedly occupied before concluding stopped
            ipc_ping = None

    port_busy = _is_tcp_port_listening(bind_host, bind_port)

    if ipc_ping is None:
        if port_busy:
            http_id = _fetch_http_server_identity(bind_host, bind_port, timeout=timeout)
            if http_id and http_id.get("service") == "luna-sol-orchestrator":
                raise ServerIdentityError(
                    "PORT_OCCUPIED_BY_DIFFERENT_ORCHESTRATOR_STATE_ROOT: "
                    f"http://{bind_host}:{bind_port} is serving another Deciplain state_root "
                    f"(socket {sock_path} is not active for this server)."
                )
            raise ServerIdentityError(
                f"PORT_OCCUPIED_BY_UNEXPECTED_SERVICE: loopback port {bind_host}:{bind_port} is already "
                "in use by an unrecognized service. Refusing to arm handoff or launch browser."
            )
        return None

    # Validate IPC ping payload strictly
    if not ipc_ping.get("ok") or ipc_ping.get("service") != "luna-sol-orchestrator":
        raise ServerIdentityError(f"IPC_UNEXPECTED_SERVICE: launcher socket returned {ipc_ping!r}.")
    if ipc_ping.get("state_root_sha256") != expected_root_hash:
        raise ServerIdentityError("SOCKET_STATE_ROOT_MISMATCH: launcher socket belongs to a different state_root.")
    if str(ipc_ping.get("bind_host")) != bind_host or int(ipc_ping.get("bind_port", -1)) != bind_port:
        raise ServerIdentityError(
            f"SOCKET_BIND_MISMATCH: server on {sock_path} is bound to "
            f"{ipc_ping.get('bind_host')}:{ipc_ping.get('bind_port')}, expected {bind_host}:{bind_port}."
        )
    server_pid = int(ipc_ping.get("pid") or -1)
    if not _is_pid_alive_same_uid(server_pid):
        raise ServerIdentityError(f"SERVER_PID_INVALID: IPC reported pid={server_pid} not owned/alive.")

    # Cross-check PID file only as diagnostic; never trust stale/invalid PID file over verified IPC+HTTP
    if not port_busy:
        raise ServerIdentityError(
            f"SERVER_HTTP_UNREACHABLE: launcher.sock responded (pid={server_pid}) but {bind_host}:{bind_port} is not listening."
        )

    http_id = _fetch_http_server_identity(bind_host, bind_port, timeout=timeout)
    if http_id is None:
        raise ServerIdentityError(
            f"HTTP_IDENTITY_MISMATCH: port {bind_host}:{bind_port} did not return valid Deciplain server-identity."
        )
    if (
        http_id.get("service") != "luna-sol-orchestrator"
        or http_id.get("server_instance_id") != ipc_ping.get("server_instance_id")
        or http_id.get("state_root_sha256") != expected_root_hash
    ):
        raise ServerIdentityError(
            "HTTP_IPC_INSTANCE_MISMATCH: HTTP listener identity does not match launcher.sock server_instance_id."
        )

    return {
        "verified": True,
        "pid": server_pid,
        "bind_host": bind_host,
        "bind_port": bind_port,
        "server_instance_id": ipc_ping["server_instance_id"],
        "backend_code_fingerprint": (
            http_id.get("backend_code_fingerprint") or ipc_ping.get("backend_code_fingerprint")
        ),
        "state_root": str(resolved_root),
        "state_root_sha256": expected_root_hash,
        "live_conversation_enabled": bool(http_id.get("live_conversation_enabled", False)),
    }


def ensure_server_running(
    *,
    state_root: Path,
    host: str = DEFAULT_ORCHESTRATOR_HOST,
    port: int = DEFAULT_ORCHESTRATOR_PORT,
    repo_root: Optional[Path] = None,
    startup_timeout_seconds: Optional[float] = None,
) -> Dict[str, Any]:
    """Ensures our verified loopback-only Deciplain server is running in `--daemon-mode` (zero secrets logged)."""
    if startup_timeout_seconds is None:  # Linux as before; a first start elsewhere can wait on antivirus scans
        startup_timeout_seconds = 10.0 if host_platform() == LINUX else 30.0
    bind_host = assert_loopback_bind_host(host)
    bind_port = int(port)
    resolved_root = state_root.expanduser().resolve()
    _assert_not_protected_state_location(resolved_root)
    ensure_private_dir(resolved_root)

    cwd = (repo_root or Path(__file__).resolve().parent.parent).resolve()
    expected_code_fp = compute_backend_code_fingerprint(cwd)
    restarted_stale = False

    existing = verify_running_server_identity(resolved_root, bind_host, bind_port)
    if existing is not None:
        running_fp = existing.get("backend_code_fingerprint")
        if running_fp == expected_code_fp:
            return {"started_new": False, "restarted_stale": False, "identity": existing}
        # Running UI daemon was started from older backend Python code than what is installed on disk;
        # cleanly restart ONLY the verified UI daemon (never touching autonomous LocalExecutionService workers).
        stop_verified_server(state_root=resolved_root, host=bind_host, port=bind_port)
        restarted_stale = True
    log_path = resolved_root / "server.log"
    if log_path.is_symlink():
        raise ServerIdentityError("SYMLINK_ESCAPE_FORBIDDEN: server.log cannot be a symlink.")
    log_fd = os.open(str(log_path), os.O_CREAT | os.O_APPEND | os.O_WRONLY, 0o600)
    try:
        os.chmod(log_path, 0o600)
    except OSError:
        pass

    cmd = [
        sys.executable,
        "-m",
        "backend.orchestrator_server",
        "--host",
        bind_host,
        "--port",
        str(bind_port),
        "--state-root",
        str(resolved_root),
        "--daemon-mode",
    ]
    spawn_env = os.environ.copy()
    if is_posix() and not spawn_env.get("DBUS_SESSION_BUS_ADDRESS"):
        runtime_dir = spawn_env.get("XDG_RUNTIME_DIR") or f"/run/user/{current_user_id()}"
        bus_sock = Path(runtime_dir) / "bus"
        if bus_sock.exists():
            spawn_env["DBUS_SESSION_BUS_ADDRESS"] = f"unix:path={bus_sock}"
            spawn_env.setdefault("XDG_RUNTIME_DIR", runtime_dir)

    proc: Optional[subprocess.Popen[bytes]] = None
    try:
        proc = subprocess.Popen(
            cmd,
            cwd=str(cwd),
            env=spawn_env,
            stdin=subprocess.DEVNULL,
            stdout=log_fd,
            stderr=log_fd,
            **detached_popen_kwargs(),
            close_fds=True,
        )
    finally:
        os.close(log_fd)

    deadline = time.monotonic() + float(startup_timeout_seconds)
    last_err: Optional[str] = None
    while time.monotonic() < deadline:
        if proc.poll() is not None:
            raise ServerIdentityError(
                f"SERVER_EXITED_EARLY: orchestrator_server exited with code {proc.returncode}. Inspect {log_path}."
            )
        try:
            ident = verify_running_server_identity(resolved_root, bind_host, bind_port, timeout=1.0)
            if ident is not None:
                return {"started_new": True, "restarted_stale": restarted_stale, "identity": ident}
        except ServerIdentityError as exc:
            last_err = str(exc)
        time.sleep(0.15)

    raise ServerIdentityError(
        f"SERVER_STARTUP_TIMEOUT: orchestrator_server did not pass identity verification within "
        f"{startup_timeout_seconds:.1f}s ({last_err or 'no response'})."
    )


def stop_verified_server(
    *,
    state_root: Path,
    host: str = DEFAULT_ORCHESTRATOR_HOST,
    port: int = DEFAULT_ORCHESTRATOR_PORT,
    wait_seconds: float = 5.0,
) -> Dict[str, Any]:
    """Safely stops ONLY a server verified via IPC + HTTP identity (never blindly trusts `server.pid`).

    Never sends any signal to autonomous `LocalExecutionService` workers.
    """
    resolved_root = state_root.expanduser().resolve()
    ident = verify_running_server_identity(resolved_root, host, port)
    if ident is None:
        return {"stopped": False, "already_stopped": True}

    pid = int(ident["pid"])
    terminate_process(pid)  # POSIX SIGTERM; Windows ends only this process, never its workers
    deadline = time.monotonic() + float(wait_seconds)
    while time.monotonic() < deadline:
        if not _is_pid_alive_same_uid(pid):
            return {"stopped": True, "pid": pid, "workers_untouched": True}
        time.sleep(0.1)
    raise ServerIdentityError(f"SERVER_STOP_TIMEOUT: verified server pid={pid} did not exit within {wait_seconds}s.")


def arm_browser_handoff(
    *,
    state_root: Path,
    host: str = DEFAULT_ORCHESTRATOR_HOST,
    port: int = DEFAULT_ORCHESTRATOR_PORT,
    keyring: Optional[DeviceKeyringBackend] = None,
    device_id: Optional[str] = None,
    exclude_device_id: Optional[str] = None,
    clock_fn: Callable[[], float] = time.time,
) -> Dict[str, Any]:
    """Authenticates launcher to `launcher.sock` via KDE Wallet Ed25519 key to arm a 15s browser-profile handoff.

    Each profile (browser, Deciplain's own window) holds its own key, so only its own device can sign it in:
    `device_id` picks one, `exclude_device_id` leaves out the one that belongs to the other profile.
    Fails closed if KDE Wallet is unavailable (never creates plaintext fallback credentials).
    """
    bind_host = assert_loopback_bind_host(host)
    bind_port = int(port)
    resolved_root = state_root.expanduser().resolve()
    expected_origin = f"http://{f'[{bind_host}]' if ':' in bind_host else bind_host}:{bind_port}"
    sock_path = launcher_socket_path(resolved_root)
    kr = keyring or default_keyring()

    store = TrustedDeviceStore(resolved_root, clock_fn=clock_fn)
    now = float(clock_fn())
    candidates = [
        rec
        for rec in store.list_devices(include_inactive=False)
        if rec.is_active_at(now)
        and rec.linux_uid == current_user_id()
        and rec.expected_origin == expected_origin
        and (device_id is None or rec.device_id == device_id)
        and (exclude_device_id is None or rec.device_id != exclude_device_id)
    ]
    if not candidates:
        return {
            "armed": False,
            "fallback_manual_unlock": True,
            "reason": "NO_ACTIVE_ENROLLED_DEVICE: no active trusted device enrolled for this origin/state_root.",
        }

    # Prefer most recently used or created active device
    candidates.sort(key=lambda r: (r.last_used_at_epoch or 0.0, r.created_at_epoch), reverse=True)
    target = candidates[0]

    try:
        raw_priv = kr.load_device_private_key(state_root=resolved_root, device_id=target.device_id)
    except KeyringUnavailableError as exc:
        return {
            "armed": False,
            "fallback_manual_unlock": True,
            "reason": str(exc),
        }

    if raw_priv is None:
        return {
            "armed": False,
            "fallback_manual_unlock": True,
            "reason": f"KEYRING_KEY_MISSING: KDE Wallet has no Ed25519 key for active device {target.device_id}.",
        }

    priv_buf = bytearray(raw_priv)
    try:
        begin_resp = send_launcher_ipc_request(
            sock_path,
            {"op": "arm_begin", "device_id": target.device_id},
        )
        if not begin_resp.get("ok"):
            return {
                "armed": False,
                "fallback_manual_unlock": True,
                "reason": str(begin_resp.get("error") or "ARM_BEGIN_FAILED"),
            }
        nonce_b64 = str(begin_resp["nonce_b64"])
        root_hash = str(begin_resp["state_root_sha256"])
        if root_hash != state_root_sha256(resolved_root):
            raise ServerIdentityError("ARM_STATE_ROOT_MISMATCH: server returned unexpected state_root hash.")

        transcript = build_handoff_arm_transcript(target.device_id, root_hash, nonce_b64)
        sig_b64 = sign_ed25519(bytes(priv_buf), transcript)
    finally:
        for i in range(len(priv_buf)):
            priv_buf[i] = 0

    complete_resp = send_launcher_ipc_request(
        sock_path,
        {
            "op": "arm_complete",
            "device_id": target.device_id,
            "nonce_b64": nonce_b64,
            "signature_b64": sig_b64,
        },
    )
    if not complete_resp.get("ok"):
        return {
            "armed": False,
            "fallback_manual_unlock": True,
            "reason": str(complete_resp.get("error") or "ARM_COMPLETE_FAILED"),
        }

    return {
        "armed": True,
        "fallback_manual_unlock": False,
        "device_id": target.device_id,
        "ttl_seconds": complete_resp.get("ttl_seconds", 15.0),
    }


def ensure_isolated_browser_profile_dir(state_root: Path) -> Path:
    resolved_root = state_root.expanduser().resolve()
    profile_dir = resolved_root / BROWSER_PROFILE_DIRNAME
    if profile_dir.is_symlink():
        raise PermissionError(f"SYMLINK_ESCAPE_FORBIDDEN: browser profile path cannot be a symlink ({profile_dir}).")
    ensure_private_dir(profile_dir)
    return profile_dir


# Chromium-based browsers that support an isolated `--app` window with its own profile, in order of preference.
# Google Chrome stays first, so existing installations open exactly as before.
APP_WINDOW_BROWSERS: Tuple[str, ...] = (
    "google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "brave-browser", "brave",
    "microsoft-edge", "microsoft-edge-stable", "vivaldi", "vivaldi-stable",
)


# Without a Chromium-based browser: Firefox in a window of its own, with a separate, extension-free profile inside the
# state folder (Firefox has no app-window mode). The trusted-device key then lives in that profile, as it does in the
# Chromium profile.
SEPARATE_PROFILE_BROWSERS: Tuple[str, ...] = ("firefox", "firefox-esr")
FIREFOX_PROFILE_DIRNAME = "browser_profile_firefox"
_FIREFOX_PREFS = (
    'user_pref("browser.shell.checkDefaultBrowser", false);',
    'user_pref("browser.aboutwelcome.enabled", false);',
    'user_pref("browser.startup.homepage_override.mstone", "ignore");',
    'user_pref("datareporting.policy.firstRunURL", "");',
    'user_pref("trailhead.firstrun.didSeeAboutWelcome", true);',
)


def find_app_window_browser() -> Optional[str]:
    if host_platform() != LINUX:  # Windows, macOS: standard install folders (Edge ships with Windows 10 and 11)
        return platform_desktop.find_browser("chromium")
    for name in APP_WINDOW_BROWSERS:
        found = shutil.which(name)
        if found:
            return found
    return None


def find_separate_profile_browser() -> Optional[str]:
    if host_platform() != LINUX:
        return platform_desktop.find_browser("firefox")
    for name in SEPARATE_PROFILE_BROWSERS:
        found = shutil.which(name)
        if found:
            return found
    return None


def ensure_firefox_profile_dir(state_root: Path) -> Path:
    resolved_root = state_root.expanduser().resolve()
    profile_dir = resolved_root / FIREFOX_PROFILE_DIRNAME
    if profile_dir.is_symlink():
        raise PermissionError(f"SYMLINK_ESCAPE_FORBIDDEN: browser profile path cannot be a symlink ({profile_dir}).")
    profile_dir.mkdir(parents=True, exist_ok=True)
    os.chmod(profile_dir, 0o700)
    prefs = profile_dir / "user.js"
    if not prefs.is_symlink():
        prefs.write_text("\n".join(_FIREFOX_PREFS) + "\n", encoding="utf-8")
    return profile_dir


def build_chrome_launch_command(
    *,
    state_root: Path,
    url: str,
    chrome_binary: Optional[str] = None,
) -> List[str]:
    """Builds the clean zero-secret Chrome `--app` launch argv using a dedicated extension-free profile."""
    if "?" in url or "#" in url:
        raise ValueError("SECRET_LEAK_GUARD: launch URL must not contain query parameters or fragments.")
    chrome_bin = chrome_binary or find_app_window_browser()
    if not chrome_bin:
        firefox_bin = find_separate_profile_browser()
        if firefox_bin:
            return [firefox_bin, "--new-instance", "--profile", str(ensure_firefox_profile_dir(state_root)), url]
        raise RuntimeError(
            "CHROME_NOT_FOUND: Deciplain opens in a window with its own browser profile, which needs a Chromium-based "
            f"browser ({', '.join(APP_WINDOW_BROWSERS)}) or Firefox. Install one, or start with --no-browser and open "
            f"{url} yourself and unlock it once with: python3 -m integration.operator_cli session issue-unlock"
        )
    profile_dir = ensure_isolated_browser_profile_dir(state_root)
    return [
        chrome_bin,
        f"--app={url}",
        f"--user-data-dir={profile_dir}",
        "--no-first-run",
        "--no-default-browser-check",
    ] + ([f"--class={CHROME_APP_CLASS}"] if host_platform() == LINUX else [])


def _notify_desktop_nonsecret(message: str) -> None:
    """Optional non-secret KDE passive notification when falling back to manual unlock."""
    if host_platform() != LINUX:
        platform_desktop.notify("Deciplain", str(message)[:240])
        return
    if not (os.environ.get("WAYLAND_DISPLAY") or os.environ.get("DISPLAY")):
        return
    kdialog = shutil.which("kdialog")
    if not kdialog:
        return
    try:
        subprocess.Popen(
            [kdialog, "--title", "Deciplain", "--passivepopup", str(message)[:240], "5"],
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            **detached_popen_kwargs(),
        )
    except OSError:
        pass


def format_desktop_startup_error(exc: Exception) -> str:
    """Translates startup exceptions into plain-language non-secret KDE error text."""
    raw = str(exc or "").strip()
    if "PORT_OCCUPIED_BY_DIFFERENT_ORCHESTRATOR_STATE_ROOT" in raw:
        return (
            "Deciplain could not start because another Deciplain instance using a different state folder "
            "is already listening on the local port. Stop the other instance before reopening."
        )
    if "PORT_OCCUPIED_BY_UNEXPECTED_SERVICE" in raw:
        return (
            "Deciplain could not start because another local program is already using its loopback port (127.0.0.1:8000). "
            "Close that program or launch Deciplain on a different local port."
        )
    if "CHROME_NOT_FOUND" in raw:
        return (
            "Deciplain could not open its window because no supported browser was found: a Chromium-based one "
            "(Google Chrome, Chromium, Brave, Microsoft Edge, Vivaldi) or Firefox. Install one and start Deciplain again."
        )
    if "APP_WINDOW_UNAVAILABLE" in raw:
        return "Deciplain could not open its own window." + raw.split("APP_WINDOW_UNAVAILABLE:", 1)[1][:200]
    if "SERVER_EXITED_EARLY" in raw or "SERVER_STARTUP_TIMEOUT" in raw:
        return (
            "The local Deciplain background service failed to become ready in time. "
            "Check server.log in the Deciplain state folder (run `deciplain doctor` to see where it is)."
        )
    if "SOCKET_SECURITY_FAILURE" in raw or "SOCKET_OWNER_MISMATCH" in raw or "SYMLINK_ESCAPE_FORBIDDEN" in raw:
        return (
            "Deciplain refused to start because its local state directory or socket permissions failed a safety check."
        )
    # Strip anything resembling secret/token strings conservatively
    safe_summary = raw.splitlines()[0][:240] if raw else type(exc).__name__
    for marker in ("orch_unlock_", "fg_", "sk-", "Bearer ", "hmac", "secret"):
        if marker.lower() in safe_summary.lower():
            return "Deciplain could not start its local desktop service. Inspect server.log for non-secret diagnostics."
    return f"Deciplain could not start: {safe_summary}"


def show_desktop_startup_error(
    message: str,
    *,
    notifier: Optional[Callable[[List[str]], Any]] = None,
) -> bool:
    """Displays a native KDE error dialog/notification on startup failure (zero secrets; silent on success)."""
    if os.environ.get("LUNA_SOL_SUPPRESS_DESKTOP_DIALOG") == "1":
        return False
    if notifier is None and host_platform() != LINUX:
        return platform_desktop.show_error_dialog("Deciplain — Unable to Start", str(message or "Deciplain could not start.")[:360])
    if notifier is None and not (os.environ.get("WAYLAND_DISPLAY") or os.environ.get("DISPLAY")):
        return False
    safe_msg = str(message or "Deciplain could not start.")[:360]
    cmd: Optional[List[str]] = None
    kdialog = shutil.which("kdialog")
    if kdialog:
        cmd = [kdialog, "--title", "Deciplain — Unable to Start", "--error", safe_msg]
    else:
        notify_send = shutil.which("notify-send")
        if notify_send:
            cmd = [notify_send, "-u", "critical", "Deciplain — Unable to Start", safe_msg]
    if cmd is None:
        return False
    try:
        if notifier is not None:
            notifier(cmd)
        else:
            subprocess.Popen(
                cmd,
                stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                **detached_popen_kwargs(),
                close_fds=True,
            )
        return True
    except OSError:
        return False


def auto_enroll_first_launch_device(
    *,
    state_root: Path,
    host: str = DEFAULT_ORCHESTRATOR_HOST,
    port: int = DEFAULT_ORCHESTRATOR_PORT,
    keyring: Optional[DeviceKeyringBackend] = None,
    device_label: str = "Debian KDE Workstation",
    owner_actor: str = "local_owner",
    clock_fn: Callable[[], float] = time.time,
) -> Dict[str, Any]:
    """One-click first-launch trusted-device pairing via KDE Wallet + SO_PEERCRED launcher IPC.

    Eliminates manual terminal unlock tokens and `operator_cli device pair` ceremonies on a
    trusted local machine while preserving Ed25519 (KDE Wallet) + non-extractable WebCrypto
    P-256 (isolated Chrome profile) dual-key isolation and zero secrets in URLs/argv/logs.
    Fails closed gracefully if KDE Wallet is unavailable.
    """
    import hashlib
    import secrets as _secrets

    bind_host = assert_loopback_bind_host(host)
    bind_port = int(port)
    resolved_root = state_root.expanduser().resolve()
    expected_origin = f"http://{f'[{bind_host}]' if ':' in bind_host else bind_host}:{bind_port}"
    sock_path = launcher_socket_path(resolved_root)
    kr = keyring or default_keyring()

    TrustedDeviceStore(resolved_root, clock_fn=clock_fn)

    device_id = f"dev_{_secrets.token_hex(12)}"
    dummy_code = f"auto_{_secrets.token_urlsafe(18)}"
    dummy_code_sha = hashlib.sha256(dummy_code.encode("utf-8")).hexdigest()
    raw_priv, pub_b64 = generate_ed25519_keypair()
    priv_buf = bytearray(raw_priv)
    stored_in_keyring = False
    try:
        kr.store_device_private_key(
            state_root=resolved_root,
            device_id=device_id,
            device_label=device_label,
            private_key_bytes=bytes(priv_buf),
            created_at_epoch=float(clock_fn()),
        )
        stored_in_keyring = True
        readback = kr.load_device_private_key(state_root=resolved_root, device_id=device_id)
        if readback != bytes(priv_buf):
            raise KeyringUnavailableError("KEYRING_READBACK_MISMATCH")

        b_resp = send_launcher_ipc_request(sock_path, {"op": "enroll_begin", "device_id": device_id})
        if not b_resp.get("ok"):
            raise RuntimeError(str(b_resp.get("error") or "ENROLL_BEGIN_FAILED"))
        nonce_b64 = str(b_resp["nonce_b64"])
        root_hash = str(b_resp["state_root_sha256"])
        transcript = build_device_enroll_transcript(device_id, root_hash, nonce_b64)
        sig_b64 = sign_ed25519(bytes(priv_buf), transcript)

        c_resp = send_launcher_ipc_request(
            sock_path,
            {
                "op": "enroll_complete",
                "device_id": device_id,
                "device_label": device_label,
                "owner_actor": owner_actor,
                "device_public_key_ed25519_b64": pub_b64,
                "nonce_b64": nonce_b64,
                "signature_b64": sig_b64,
                "enrollment_code_sha256": dummy_code_sha,
                "ttl_days": 90,
            },
        )
        if not c_resp.get("ok"):
            raise RuntimeError(str(c_resp.get("error") or "ENROLL_COMPLETE_FAILED"))

        arm_resp = send_launcher_ipc_request(
            sock_path,
            {
                "op": "arm_auto_enroll",
                "device_id": device_id,
                "device_label": device_label,
                "owner_actor": owner_actor,
                "expected_origin": expected_origin,
                "enrollment_code_sha256": dummy_code_sha,
                "ttl_seconds": 60.0,
            },
        )
        if not arm_resp.get("ok"):
            raise RuntimeError(str(arm_resp.get("error") or "ARM_AUTO_ENROLL_FAILED"))

        return {
            "armed": True,
            "auto_enroll": True,
            "device_id": device_id,
            "challenge_id": arm_resp.get("challenge_id"),
            "fallback_manual_unlock": False,
        }
    except KeyringUnavailableError as exc:
        if stored_in_keyring:
            try:
                kr.delete_device_private_key(state_root=resolved_root, device_id=device_id)
            except Exception:
                pass
        return {
            "armed": False,
            "auto_enroll": False,
            "fallback_manual_unlock": True,
            "reason": f"KEYRING_UNAVAILABLE: {exc}",
        }
    except Exception as exc:
        if stored_in_keyring:
            try:
                kr.delete_device_private_key(state_root=resolved_root, device_id=device_id)
            except Exception:
                pass
        return {
            "armed": False,
            "auto_enroll": False,
            "fallback_manual_unlock": True,
            "reason": f"AUTO_ENROLL_FAILED: {exc}",
        }
    finally:
        for i in range(len(priv_buf)):
            priv_buf[i] = 0


def _arm_sign_in(
    *,
    state_root: Path,
    host: str,
    port: int,
    keyring: Optional[DeviceKeyringBackend],
    own_window: bool,
) -> Dict[str, Any]:
    """Arms the trusted-device sign-in for the profile that is about to open, and pairs that profile when it has no
    active device yet (first launch, or the first time Deciplain opens in its own window instead of a browser)."""
    window_device = desktop_window.paired_device_id(state_root)
    if own_window and window_device is None:
        arm_result: Dict[str, Any] = {
            "armed": False,
            "fallback_manual_unlock": True,
            "reason": "NO_ACTIVE_ENROLLED_DEVICE: Deciplain's own window is not paired yet.",
        }
    else:
        arm_result = arm_browser_handoff(
            state_root=state_root,
            host=host,
            port=port,
            keyring=keyring,
            device_id=window_device if own_window else None,
            exclude_device_id=None if own_window else window_device,
        )
    # First-launch one-click auto-pairing: when no device is enrolled yet and KDE Wallet is available,
    # automatically pair this isolated desktop profile without requiring manual terminal tokens!
    if not arm_result.get("armed") and str(arm_result.get("reason") or "").startswith("NO_ACTIVE_ENROLLED_DEVICE"):
        arm_result = auto_enroll_first_launch_device(
            state_root=state_root,
            host=host,
            port=port,
            keyring=keyring,
            **({"device_label": "Deciplain app window"} if own_window else {}),
        )
        if own_window and arm_result.get("armed"):
            desktop_window.remember_paired_device(state_root, str(arm_result["device_id"]))
    if not arm_result.get("armed"):
        _notify_desktop_nonsecret(
            "Trusted-device sign-in through the system keyring is unavailable; opening Deciplain in manual unlock mode."
        )
    return arm_result


WINDOW_READY_TIMEOUT_SECONDS = 45.0  # the first start of the web view can wait on antivirus scans


def _start_own_window(state_root: Path, url: str) -> "subprocess.Popen[bytes]":
    """Starts Deciplain's window process. It appears at once and waits for `show_window` before loading the page."""
    return subprocess.Popen(
        [sys.executable, *(["-I"] if sys.flags.isolated else []), "-X", "utf8", "-m", "backend.desktop_window",
         "--url", url, "--state-root", str(state_root)],
        cwd=str(Path(__file__).resolve().parent.parent),
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        **detached_popen_kwargs(),
        close_fds=True,
    )


def _wait_for_own_window(state_root: Path, proc: Optional["subprocess.Popen[bytes]"],
                         timeout_seconds: float = WINDOW_READY_TIMEOUT_SECONDS) -> Optional[int]:
    """The window's handle once it can load the page, or None when its web view could not start."""
    from backend.platform_support import window_windows

    deadline = time.monotonic() + timeout_seconds
    while time.monotonic() < deadline:
        hwnd = window_windows.find_window(state_root)
        if hwnd is not None and window_windows.window_is_ready(hwnd):
            return hwnd
        if hwnd is None and (proc is None or proc.poll() is not None):
            return None
        time.sleep(0.03)
    return None


def _open_in_own_window(*, state_root: Path, host: str, port: int, url: str, repo_root: Optional[Path],
                        keyring: Optional[DeviceKeyringBackend], enroll_mode: bool) -> Tuple[Dict[str, Any], Optional[Dict[str, Any]], str]:
    """Opens (or brings back) Deciplain's own window. The window and the server start side by side; the sign-in is
    armed only when the window can load the page, so its 15 seconds never run out during a slow first start.
    Returns (server, handoff, problem); handoff is None when the caller should open a browser window instead."""
    from backend.platform_support import window_windows

    ensure_private_dir(state_root)
    proc = None if window_windows.find_window(state_root) is not None else _start_own_window(state_root, url)
    try:
        srv = ensure_server_running(state_root=state_root, host=host, port=port, repo_root=repo_root)
    except Exception:
        if proc is not None:  # no server: do not leave a window waiting for one
            proc.terminate()
        raise
    hwnd = _wait_for_own_window(state_root, proc)
    if hwnd is None:
        if proc is not None and proc.poll() is None:
            proc.terminate()
        return srv, None, "Deciplain's own window could not start (see window.log in the state folder)."
    if enroll_mode:
        handoff: Dict[str, Any] = {"armed": False, "fallback_manual_unlock": True,
                                   "reason": "ENROLL_MODE: opening Deciplain's window for one-time manual unlock & pairing."}
    else:
        handoff = _arm_sign_in(state_root=state_root, host=host, port=port, keyring=keyring, own_window=True)
    window_windows.show_window(hwnd)
    return srv, handoff, ""


def launch_desktop_session(
    *,
    state_root: Path,
    host: str = DEFAULT_ORCHESTRATOR_HOST,
    port: int = DEFAULT_ORCHESTRATOR_PORT,
    repo_root: Optional[Path] = None,
    keyring: Optional[DeviceKeyringBackend] = None,
    enroll_mode: bool = False,
    open_browser: bool = True,
    chrome_binary: Optional[str] = None,
    browser_spawner: Optional[Callable[[List[str]], Any]] = None,
    window: str = "auto",
) -> Dict[str, Any]:
    """Full daily desktop launch flow: verify/start server -> Ed25519 arm (if not enroll_mode) -> open the window.

    `window`: "auto" opens Deciplain's own window where the system has a web view for it (Windows with WebView2) and a
    browser window everywhere else; "browser" always opens a browser window; "app" refuses to fall back to a browser."""
    bind_host = assert_loopback_bind_host(host)
    bind_port = int(port)
    resolved_root = state_root.expanduser().resolve()
    _assert_not_protected_state_location(resolved_root)
    host_fmt = f"[{bind_host}]" if ":" in bind_host else bind_host
    clean_url = f"http://{host_fmt}:{bind_port}"

    window_problem = ""
    srv: Optional[Dict[str, Any]] = None
    if open_browser and window != "browser" and chrome_binary is None and browser_spawner is None:
        engine = desktop_window.runtime_status()
        window_problem = str(engine["reason"])
        if engine["available"]:
            srv, handoff, window_problem = _open_in_own_window(
                state_root=resolved_root, host=bind_host, port=bind_port, url=clean_url, repo_root=repo_root,
                keyring=keyring, enroll_mode=enroll_mode)
            if handoff is not None:
                return {
                    "ok": True,
                    "url": clean_url,
                    "server": srv,
                    "handoff": handoff,
                    "window": "app",
                    "window_engine": f"{engine['engine']} {engine['version']}",
                    "browser_launched": False,
                    "chrome_argv": [],
                    "profile_dir": str(resolved_root / desktop_window.WINDOW_PROFILE_DIRNAME),
                    "workers_untouched": True,
                }
        if window == "app":
            raise RuntimeError(f"APP_WINDOW_UNAVAILABLE: {window_problem}")

    if srv is None:
        srv = ensure_server_running(
            state_root=resolved_root,
            host=bind_host,
            port=bind_port,
            repo_root=repo_root,
        )

    if enroll_mode:
        arm_result: Dict[str, Any] = {
            "armed": False,
            "fallback_manual_unlock": True,
            "reason": "ENROLL_MODE: opening isolated app profile for one-time manual unlock & pairing.",
        }
    else:
        # Without opening anything (--no-browser), arm the profile that is in daily use: Deciplain's own window once paired.
        own_profile = (not open_browser and window != "browser" and desktop_window.runtime_status()["available"]
                       and desktop_window.paired_device_id(resolved_root) is not None)
        arm_result = _arm_sign_in(state_root=resolved_root, host=bind_host, port=bind_port, keyring=keyring, own_window=own_profile)

    try:
        chrome_cmd = build_chrome_launch_command(
            state_root=resolved_root,
            url=clean_url,
            chrome_binary=chrome_binary,
        )
    except RuntimeError as exc:
        # `--no-browser` (headless machines, or the manual-unlock fallback) must not need a browser installed.
        if open_browser or "CHROME_NOT_FOUND" not in str(exc):
            raise
        chrome_cmd = []

    browser_launched = False
    if open_browser:
        if browser_spawner is not None:
            browser_spawner(chrome_cmd)
        else:
            subprocess.Popen(
                chrome_cmd,
                stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                **detached_popen_kwargs(),
                close_fds=True,
            )
        browser_launched = True

    return {
        "ok": True,
        "url": clean_url,
        "server": srv,
        "handoff": arm_result,
        "window": "browser" if browser_launched else "none",
        "window_fallback_reason": window_problem,
        "browser_launched": browser_launched,
        "chrome_argv": chrome_cmd,
        "profile_dir": str(resolved_root / BROWSER_PROFILE_DIRNAME),
        "workers_untouched": True,
    }


def render_kde_desktop_entry(
    *,
    state_root: Path = DEFAULT_ORCHESTRATOR_STATE_ROOT,
    host: str = DEFAULT_ORCHESTRATOR_HOST,
    port: int = DEFAULT_ORCHESTRATOR_PORT,
    repo_root: Optional[Path] = None,
    python_executable: Optional[str] = None,
) -> str:
    """Renders a clean XDG `.desktop` entry for Debian KDE Applications menu (zero secrets)."""
    bind_host = assert_loopback_bind_host(host)
    bind_port = int(port)
    resolved_root = state_root.expanduser().resolve()
    cwd = (repo_root or Path(__file__).resolve().parent.parent).resolve()
    py_bin = python_executable or sys.executable
    return "\n".join(
        [
            "[Desktop Entry]",
            "Version=1.0",
            "Type=Application",
            "Name=Deciplain",
            "GenericName=Local AI Engineering Orchestrator",
            "Comment=Launch the local, loopback-only Deciplain AI engineering orchestrator",
            f"Icon={DESKTOP_ICON_NAME}",
            f"Exec={py_bin} -m backend.orchestrator_launcher --state-root {resolved_root} --host {bind_host} --port {bind_port}",
            f"Path={cwd}",
            "Terminal=false",
            "Categories=Development;Utility;",
            f"StartupWMClass={CHROME_APP_CLASS}",
            "StartupNotify=true",
            "",
        ]
    )


def _install_desktop_icons(hicolor_dir: Path, *, repo_root: Optional[Path] = None) -> List[str]:
    """Copies the Deciplain app icon (from `brand/`) into the XDG icon theme next to the desktop entry."""
    root = (repo_root or Path(__file__).resolve().parent.parent).resolve()
    installed: List[str] = []
    sources = [(f"{s}x{s}", root / "brand" / "png" / "app-icon" / f"deciplain-{s}.png", "png") for s in DESKTOP_ICON_SIZES]
    sources.append(("scalable", root / "brand" / "svg" / "deciplain-app-icon.svg", "svg"))
    for folder, src, ext in sources:
        if not src.is_file() or src.is_symlink():
            continue
        dest_dir = hicolor_dir / folder / "apps"
        dest_dir.mkdir(parents=True, exist_ok=True)
        dest = dest_dir / f"{DESKTOP_ICON_NAME}.{ext}"
        if dest.is_symlink():
            raise PermissionError(f"SYMLINK_ESCAPE_FORBIDDEN: icon target cannot be a symlink ({dest}).")
        dest.write_bytes(src.read_bytes())
        os.chmod(dest, 0o644)
        installed.append(str(dest))
    return installed


def install_kde_desktop_entry(
    *,
    state_root: Path = DEFAULT_ORCHESTRATOR_STATE_ROOT,
    host: str = DEFAULT_ORCHESTRATOR_HOST,
    port: int = DEFAULT_ORCHESTRATOR_PORT,
    applications_dir: Optional[Path] = None,
    repo_root: Optional[Path] = None,
) -> Dict[str, Any]:
    app_dir = (applications_dir or (Path.home() / ".local" / "share" / "applications")).expanduser().resolve()
    app_dir.mkdir(parents=True, exist_ok=True)
    target = app_dir / DESKTOP_ENTRY_FILENAME
    if target.is_symlink():
        raise PermissionError(f"SYMLINK_ESCAPE_FORBIDDEN: desktop entry target cannot be a symlink ({target}).")
    content = render_kde_desktop_entry(
        state_root=state_root,
        host=host,
        port=port,
        repo_root=repo_root,
    )
    target.write_text(content, encoding="utf-8")
    os.chmod(target, 0o644)
    icons = _install_desktop_icons(app_dir.parent / "icons" / "hicolor", repo_root=repo_root)
    return {
        "installed": True,
        "desktop_entry_path": str(target),
        "icons_installed": icons,
        "state_root": str(state_root.expanduser().resolve()),
        "url": f"http://{assert_loopback_bind_host(host)}:{int(port)}",
    }


def remove_kde_desktop_entry(*, applications_dir: Optional[Path] = None) -> Dict[str, Any]:
    app_dir = (applications_dir or (Path.home() / ".local" / "share" / "applications")).expanduser().resolve()
    target = app_dir / DESKTOP_ENTRY_FILENAME
    if target.is_symlink():
        raise PermissionError(f"SYMLINK_ESCAPE_FORBIDDEN: desktop entry target cannot be a symlink ({target}).")
    existed = target.exists()
    if existed:
        target.unlink()
    return {"removed": existed, "desktop_entry_path": str(target)}


def build_arg_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        description="Secure local Debian KDE desktop launcher for the Deciplain Orchestrator."
    )
    p.add_argument(
        "--state-root",
        default=str(DEFAULT_ORCHESTRATOR_STATE_ROOT),
        help="Isolated orchestrator state root (default: Windows %%LOCALAPPDATA%%\\Deciplain\\state; macOS ~/Library/Application Support/Deciplain/state; Linux an existing ~/.local/state/system_orchestrator, else $XDG_STATE_HOME/deciplain).",
    )
    p.add_argument("--host", default=DEFAULT_ORCHESTRATOR_HOST, help="Loopback bind host ONLY (127.0.0.1 or ::1).")
    p.add_argument("--port", type=int, default=DEFAULT_ORCHESTRATOR_PORT, help="Local TCP port (default: 8000).")
    p.add_argument(
        "--enroll",
        action="store_true",
        help="Open the isolated Deciplain Chrome app profile without arming a handoff (for first-time pairing).",
    )
    p.add_argument("--status", action="store_true", help="Check verified server identity without opening Chrome.")
    p.add_argument("--stop", action="store_true", help="Gracefully stop the verified UI server (workers untouched).")
    p.add_argument("--no-browser", action="store_true", help="Ensure server & arm handoff without spawning Chrome.")
    p.add_argument(
        "--window",
        choices=("auto", "app", "browser"),
        default="auto",
        help="auto: Deciplain's own window where available (Windows with WebView2), else a browser window. "
             "browser: always a browser window. app: only the own window.",
    )
    p.add_argument("--close-window", action="store_true",
                   help="Close Deciplain's own window if it is open (the server and workers keep running).")
    p.add_argument(
        "--install-desktop-entry",
        action="store_true",
        help="Install the one-click Deciplain Debian KDE Applications menu entry (~/.local/share/applications).",
    )
    p.add_argument(
        "--remove-desktop-entry",
        action="store_true",
        help="Remove the installed Deciplain KDE desktop entry.",
    )
    return p


def main(argv: Optional[Sequence[str]] = None) -> int:
    args = build_arg_parser().parse_args(argv)
    state_root = Path(args.state_root).expanduser().resolve()
    try:
        if args.install_desktop_entry:
            res = install_kde_desktop_entry(state_root=state_root, host=args.host, port=args.port)
            print(json.dumps(res, indent=2))
            return 0
        if args.remove_desktop_entry:
            res = remove_kde_desktop_entry()
            print(json.dumps(res, indent=2))
            return 0
        if args.status:
            ident = verify_running_server_identity(state_root, args.host, args.port)
            print(json.dumps({"running": ident is not None, "identity": ident}, indent=2))
            return 0
        if args.close_window:
            from backend.platform_support import window_windows

            print(json.dumps({"window_closed": window_windows.close_window(state_root)}, indent=2))
            return 0
        if args.stop:
            res = stop_verified_server(state_root=state_root, host=args.host, port=args.port)
            print(json.dumps(res, indent=2))
            return 0
        res = launch_desktop_session(
            state_root=state_root,
            host=args.host,
            port=args.port,
            enroll_mode=bool(args.enroll),
            open_browser=not bool(args.no_browser),
            window=args.window,
        )
        print(json.dumps(res, indent=2))
        return 0
    except Exception as exc:
        friendly = format_desktop_startup_error(exc)
        if not (args.status or args.stop or args.close_window or args.install_desktop_entry or args.remove_desktop_entry):
            show_desktop_startup_error(friendly)
        print(json.dumps({"ok": False, "error": type(exc).__name__, "message": friendly}, indent=2), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
