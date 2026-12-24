"""Local connections between Deciplain's own processes, and who is on the other end.

- Linux: Unix sockets and `SO_PEERCRED`, unchanged.
- macOS: Unix sockets and `LOCAL_PEERCRED` / `LOCAL_PEERPID`.
- Windows (CPython has no Unix sockets): a message-mode named pipe whose access list admits only this user, that
  refuses network clients, and whose name cannot be taken over (the first instance must be ours). The server reads the
  client's process id from the pipe and checks that process's user SID; the client checks the server's the same way
  before sending anything, and lets the server identify it but never act as it.
The user identity reported for a peer is the uid on POSIX and a stable number derived from the SID on Windows; every
security decision on Windows compares full SIDs."""
from __future__ import annotations

import hashlib
import json
import os
import secrets as _secrets
import socket
import struct
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

from backend.platform_support import LINUX, MACOS, WINDOWS, PlatformFeatureUnavailable, host_platform


def unix_sockets_available() -> bool:
    return hasattr(socket, "AF_UNIX") and host_platform() != WINDOWS


# sun_path holds 108 bytes on Linux and 104 on macOS, including the terminating NUL.
SOCKET_PATH_LIMIT = {LINUX: 107, MACOS: 103}


def socket_path_limit() -> int:
    return SOCKET_PATH_LIMIT.get(host_platform(), 103)


def private_socket_path(state_dir: Path, name: str, *, create: bool = True) -> Path:
    """Where a Unix socket for `state_dir` lives: inside it when the path fits the system's limit, otherwise in a
    private per-user folder named after the state folder. That folder is the user's runtime folder ($XDG_RUNTIME_DIR)
    when it is ours and owner-only, else the temporary folder, else /tmp; it must be a real directory owned by this user with
    no group or other access, or PermissionError is raised. Server and clients get the same path for the same folder.
    Windows has no Unix sockets here (named pipes are used); the in-folder path is returned unchanged."""
    state_dir = Path(state_dir).expanduser()
    direct = state_dir / name
    if host_platform() == WINDOWS or len(os.fsencode(str(direct))) <= socket_path_limit():
        return direct
    resolved = state_dir.resolve(strict=False)
    digest = hashlib.sha256(os.fsencode(str(resolved))).hexdigest()[:12]
    uid = os.getuid()
    bases = []
    xdg = os.environ.get("XDG_RUNTIME_DIR", "")
    if xdg and _owner_only_dir(Path(xdg), uid):
        bases.append(Path(xdg))
    import tempfile

    bases.append(Path(tempfile.gettempdir()))
    if Path("/tmp") not in bases:  # $TMPDIR itself can be too deep; /tmp is short on every Unix
        bases.append(Path("/tmp"))
    for base in bases:
        folder = base / f"deciplain-{uid}-{digest}"
        path = folder / name
        if len(os.fsencode(str(path))) > socket_path_limit():
            continue
        if create and not folder.exists() and not folder.is_symlink():
            try:
                folder.mkdir(mode=0o700)
            except FileExistsError:
                pass
        if (folder.exists() or folder.is_symlink()) and not _owner_only_dir(folder, uid):
            raise PermissionError(
                f"SOCKET_DIR_INSECURE: {folder} must be a directory owned by this user with no group or other access.")
        return path
    raise OSError(f"SOCKET_PATH_TOO_LONG: no socket path for {state_dir} fits the {socket_path_limit()}-byte limit.")


def _owner_only_dir(folder: Path, uid: int) -> bool:
    import stat

    try:
        st = os.lstat(folder)
    except OSError:
        return False
    return stat.S_ISDIR(st.st_mode) and st.st_uid == uid and (st.st_mode & 0o077) == 0


def peer_credentials_available() -> bool:
    plat = host_platform()
    if plat == LINUX:
        return hasattr(socket, "SO_PEERCRED")
    return plat == MACOS and hasattr(socket, "AF_UNIX")


def named_pipes_available() -> bool:
    return host_platform() == WINDOWS


def peer_credentials(conn: socket.socket) -> Tuple[int, int, int]:
    """(pid, uid, gid) of the process on the other end of a connected Unix socket, from the kernel."""
    plat = host_platform()
    if plat == LINUX and hasattr(socket, "SO_PEERCRED"):
        creds = conn.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, struct.calcsize("3i"))
        pid, uid, gid = struct.unpack("3i", creds)
        return int(pid), int(uid), int(gid)
    if plat == MACOS:
        from backend.platform_support import _macos

        return _macos.peer_credentials(conn)
    raise PlatformFeatureUnavailable("local peer identification over Unix sockets",
                                     "Windows uses an owner-only named pipe instead.")


def current_user_id() -> int:
    """This user's identity as stored with a paired device: the uid, or on Windows a number derived from the SID."""
    if host_platform() == WINDOWS:
        from backend.platform_support import _win32

        return _win32.user_id_from_sid(_win32.current_user_sid())
    return int(os.getuid())


def pipe_name_for(state_root: Path, purpose: str = "launcher") -> str:
    """The named pipe for a state folder (Windows)."""
    digest = hashlib.sha256(str(Path(state_root).expanduser().resolve()).encode("utf-8")).hexdigest()[:32]
    return rf"\\.\pipe\deciplain-{digest}-{purpose}"


# ------------------------------------------------------------------------------------------------ Windows pipes


class PipePeerRejected(PermissionError):
    pass


class PipeServerConnection:  # pragma: no cover - Windows only
    """One accepted client. `peer()` is (pid, user id), checked against this user's SID."""

    def __init__(self, handle: int) -> None:
        from multiprocessing.connection import PipeConnection  # type: ignore[attr-defined]

        self._handle = handle
        self._conn = PipeConnection(handle)

    def peer(self) -> Tuple[int, int]:
        from backend.platform_support import _win32

        pid = _win32.pipe_peer_pid(self._handle, server_side=True)
        sid = _win32.process_user_sid(pid)
        me = _win32.current_user_sid()
        if sid is None or sid != me:
            raise PipePeerRejected("PEER_USER_FORBIDDEN: the client process does not belong to this Windows user.")
        return pid, _win32.user_id_from_sid(sid)

    def recv_message(self, timeout: float, max_bytes: int = 65536) -> bytes:
        if not self._conn.poll(timeout):
            raise TimeoutError("IPC_TIMEOUT: no request received in time.")
        return self._conn.recv_bytes(max_bytes)

    def send_message(self, data: bytes) -> None:
        self._conn.send_bytes(data)

    def close(self) -> None:
        try:
            self._conn.close()
        except OSError:
            pass


class PipeListener:  # pragma: no cover - Windows only
    """Accepts clients on an owner-only pipe. One unconnected instance always exists, so the name stays ours."""

    def __init__(self, name: str) -> None:
        from backend.platform_support import _win32

        self.name = name
        self._w = _win32
        self._pending = _win32.create_pipe_instance(name, first=True)  # fails if anyone else holds the name
        self._ov: Any = None

    def accept(self, timeout: float) -> Optional[PipeServerConnection]:
        import _winapi  # type: ignore

        if self._ov is None:
            try:
                self._ov = _winapi.ConnectNamedPipe(self._pending, overlapped=True)
            except OSError as exc:
                if getattr(exc, "winerror", None) == 232:  # ERROR_NO_DATA: a client came and left already
                    self._w.close_handle(self._pending)
                    self._pending = self._w.create_pipe_instance(self.name, first=False)
                    return None
                raise
        res = _winapi.WaitForMultipleObjects([self._ov.event], False, max(1, int(timeout * 1000)))
        if res == getattr(_winapi, "WAIT_TIMEOUT", 258):
            return None
        ov, self._ov = self._ov, None
        _, err = ov.GetOverlappedResult(True)
        handle = self._pending
        self._pending = self._w.create_pipe_instance(self.name, first=False)
        if err != 0:
            self._w.close_handle(handle)
            return None
        return PipeServerConnection(handle)

    def close(self) -> None:
        if self._ov is not None:
            try:
                self._ov.cancel()
                self._ov.GetOverlappedResult(True)
            except OSError:
                pass
            self._ov = None
        if self._pending:
            self._w.close_handle(self._pending)
            self._pending = 0


def pipe_request(name: str, payload: Dict[str, Any], *, timeout: float = 5.0) -> Dict[str, Any]:
    """Sends one JSON request over the owner-only pipe and returns the JSON answer. The server's process must run as
    this user, or nothing is sent."""
    if host_platform() != WINDOWS:
        raise PlatformFeatureUnavailable("named pipes", "Named pipes are the Windows transport.")
    import _winapi  # type: ignore  # pragma: no cover - Windows only
    from multiprocessing.connection import PipeConnection  # type: ignore[attr-defined]

    from backend.platform_support import _win32

    handle = _win32.open_pipe_client(name, int(timeout * 1000))
    try:
        _winapi.SetNamedPipeHandleState(handle, _win32.PIPE_READMODE_MESSAGE, None, None)
        server_pid = _win32.pipe_peer_pid(handle, server_side=False)
        if _win32.process_user_sid(server_pid) != _win32.current_user_sid():
            raise PipePeerRejected("PIPE_SERVER_FORBIDDEN: the pipe is not served by this Windows user's Deciplain.")
        conn = PipeConnection(handle)
    except BaseException:
        _win32.close_handle(handle)
        raise
    try:
        conn.send_bytes(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
        if not conn.poll(timeout):
            raise RuntimeError("IPC_EMPTY_RESPONSE: the launcher pipe gave no answer in time.")
        parsed = json.loads(conn.recv_bytes(65536).decode("utf-8", errors="replace"))
        if not isinstance(parsed, dict):
            raise RuntimeError("IPC_MALFORMED_RESPONSE: expected JSON object.")
        return parsed
    finally:
        conn.close()


# ------------------------------------------------------------------------------------------------ worker wake-ups


class WakeupChannel:
    """Wakes a background worker from outside. POSIX callers keep their 0600 Unix datagram socket; this is the channel
    for systems without Unix sockets: a loopback UDP port plus a random token, both written only to the owner-only
    pointer file. A datagram without the token is ignored, and a wake-up only makes the worker re-check its state
    (it never authorizes anything)."""

    def __init__(self) -> None:
        self.token = _secrets.token_hex(16)
        self.sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self.sock.bind(("127.0.0.1", 0))
        self.sock.setblocking(False)

    def pointer_text(self) -> str:
        return f"udp:127.0.0.1:{self.sock.getsockname()[1]}:{self.token}"

    def accept_packet(self, pkt: bytes) -> Optional[dict]:
        try:
            parsed = json.loads(pkt.decode("utf-8", errors="replace"))
        except json.JSONDecodeError:
            return None
        if not isinstance(parsed, dict) or not _secrets.compare_digest(str(parsed.get("token") or ""), self.token):
            return None
        return parsed

    def close(self) -> None:
        try:
            self.sock.close()
        except OSError:
            pass


def send_udp_wakeup(pointer: str, payload: Dict[str, Any]) -> bool:
    """Sends a wake-up to a `udp:127.0.0.1:<port>:<token>` pointer. Loopback only."""
    parts = pointer.strip().split(":")
    if len(parts) != 4 or parts[0] != "udp" or parts[1] != "127.0.0.1":
        return False
    try:
        port = int(parts[2])
    except ValueError:
        return False
    body = dict(payload, token=parts[3])
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.sendto(json.dumps(body).encode("utf-8"), ("127.0.0.1", port))
        return True
    except OSError:
        return False
    finally:
        s.close()
