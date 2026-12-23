"""Runtime network blocker that enforces OCCI's strict offline guarantee.

Replaces Python's socket and DNS APIs and installs a ``sys.addaudithook`` so
that any attempt by OCCI or a third-party library to open a TCP/UDP socket,
resolve external DNS names, or issue HTTP/urllib requests fails immediately with
``OfflineViolation`` and logs the attempt.
"""

from __future__ import annotations

import asyncio
import asyncio.base_events as _asyncio_base_events
import ipaddress
import logging
import shutil
import socket
import subprocess  # nosec B404
import sys
from typing import Any

_LOGGER = logging.getLogger("occi.system.offline_guard")

_ORIGINAL_CONNECT = socket.socket.connect
_ORIGINAL_CONNECT_EX = socket.socket.connect_ex
_ORIGINAL_SENDTO = socket.socket.sendto
_ORIGINAL_SENDMSG = getattr(socket.socket, "sendmsg", None)
_ORIGINAL_CREATE_CONNECTION = socket.create_connection
_ORIGINAL_GETADDRINFO = socket.getaddrinfo
_ORIGINAL_GETHOSTBYNAME = socket.gethostbyname
_ORIGINAL_GETHOSTBYNAME_EX = socket.gethostbyname_ex
_ORIGINAL_ASYNC_SOCK_CONNECT = _asyncio_base_events.BaseEventLoop.sock_connect
_ORIGINAL_ASYNC_SOCK_SENDTO = _asyncio_base_events.BaseEventLoop.sock_sendto
_WINDOWS_PROACTOR_CLS: Any = None
_ORIGINAL_PROACTOR_CONNECT: Any = None
_ORIGINAL_PROACTOR_SENDTO: Any = None
if hasattr(asyncio, "windows_events"):
    import asyncio.windows_events as _asyncio_windows_events

    _WINDOWS_PROACTOR_CLS = getattr(_asyncio_windows_events, "IocpProactor", None)
    if _WINDOWS_PROACTOR_CLS is not None:
        _ORIGINAL_PROACTOR_CONNECT = getattr(_WINDOWS_PROACTOR_CLS, "connect", None)
        _ORIGINAL_PROACTOR_SENDTO = getattr(_WINDOWS_PROACTOR_CLS, "sendto", None)

_GUARD_INSTALLED = False
_AUDIT_HOOK_INSTALLED = False
_ALLOW_LOOPBACK = False

_FIREWALL_RULE_NAME = "OCCI Offline Outbound Block"


class OfflineViolation(RuntimeError):
    """Raised whenever code attempts to use the network while offline mode is active."""


def _extract_host(address: Any) -> str:
    """Return a string host from a socket address tuple, or empty string if unknown."""
    if isinstance(address, tuple) and address:
        return str(address[0])
    if isinstance(address, str):
        return address
    return ""


def _is_loopback(address: Any) -> bool:
    """Return True strictly for IPv4 127.0.0.0/8, IPv6 ::1, or exact 'localhost'."""
    host = _extract_host(address).strip().lower()
    if not host:
        return False
    if host == "localhost":
        return True
    cleaned = host.strip("[]")
    if "%" in cleaned:
        cleaned = cleaned.split("%", 1)[0]
    try:
        ip_obj = ipaddress.ip_address(cleaned)
    except ValueError:
        return False
    return bool(ip_obj.is_loopback)


def is_offline_guard_installed() -> bool:
    """Return True if the offline socket guard has already been installed."""
    return _GUARD_INSTALLED


def _audit_hook(event: str, args: tuple[Any, ...]) -> None:
    """Enforce offline rules inside Python's sys.audit event stream."""
    if not _GUARD_INSTALLED:
        return
    if event == "urllib.Request":
        _LOGGER.error("Audit hook blocked urllib.Request attempt")
        raise OfflineViolation("OCCI is strictly offline: blocked urllib.Request")
    if event in {"socket.connect", "socket.sendto", "socket.sendmsg"}:
        address = args[1] if len(args) > 1 else None
        if _ALLOW_LOOPBACK and _is_loopback(address):
            return
        _LOGGER.error("Audit hook blocked %s attempt to %r", event, address)
        raise OfflineViolation(
            f"OCCI is strictly offline: blocked {event} to {address!r}"
        )
    if event in {"socket.getaddrinfo", "socket.gethostbyname"}:
        host = args[0] if args else None
        if _ALLOW_LOOPBACK and _is_loopback(str(host or "")):
            return
        _LOGGER.error("Audit hook blocked DNS lookup (%s) for %r", event, host)
        raise OfflineViolation(
            f"OCCI is strictly offline: blocked {event} for {host!r}"
        )


def install_offline_guard(allow_loopback: bool = False) -> None:
    """Block outbound TCP, UDP, DNS, and urllib calls by patching sockets & audit hooks."""
    global _GUARD_INSTALLED, _AUDIT_HOOK_INSTALLED, _ALLOW_LOOPBACK
    _ALLOW_LOOPBACK = bool(allow_loopback)
    if _GUARD_INSTALLED:
        return

    def _blocked_connect(self: socket.socket, address: Any) -> None:
        if _ALLOW_LOOPBACK and _is_loopback(address):
            _ORIGINAL_CONNECT(self, address)
            return
        _LOGGER.error("Blocked outbound socket.connect attempt to %r", address)
        raise OfflineViolation(
            f"OCCI is strictly offline: blocked socket.connect to {address!r}"
        )

    def _blocked_connect_ex(self: socket.socket, address: Any) -> int:
        if _ALLOW_LOOPBACK and _is_loopback(address):
            return _ORIGINAL_CONNECT_EX(self, address)
        _LOGGER.error("Blocked outbound socket.connect_ex attempt to %r", address)
        raise OfflineViolation(
            f"OCCI is strictly offline: blocked socket.connect_ex to {address!r}"
        )

    def _blocked_sendto(self: socket.socket, data: Any, *args: Any) -> int:
        address = args[-1] if args else None
        if _ALLOW_LOOPBACK and _is_loopback(address):
            return _ORIGINAL_SENDTO(self, data, *args)
        _LOGGER.error("Blocked outbound UDP socket.sendto attempt to %r", address)
        raise OfflineViolation(
            f"OCCI is strictly offline: blocked socket.sendto to {address!r}"
        )

    def _blocked_sendmsg(self: socket.socket, buffers: Any, *args: Any) -> int:
        address = args[2] if len(args) > 2 else None
        if _ALLOW_LOOPBACK and _is_loopback(address) and _ORIGINAL_SENDMSG is not None:
            return int(_ORIGINAL_SENDMSG(self, buffers, *args))
        _LOGGER.error("Blocked outbound socket.sendmsg attempt to %r", address)
        raise OfflineViolation(
            f"OCCI is strictly offline: blocked socket.sendmsg to {address!r}"
        )

    def _blocked_create_connection(
        address: tuple[str, int],
        timeout: float | None = getattr(socket, "_GLOBAL_DEFAULT_TIMEOUT", None),
        source_address: tuple[str, int] | None = None,
        *,
        all_errors: bool = False,
    ) -> socket.socket:
        if _ALLOW_LOOPBACK and _is_loopback(address):
            return _ORIGINAL_CREATE_CONNECTION(
                address,
                timeout=timeout,
                source_address=source_address,
                all_errors=all_errors,
            )
        _LOGGER.error(
            "Blocked outbound socket.create_connection attempt to %r", address
        )
        raise OfflineViolation(
            f"OCCI is strictly offline: blocked socket.create_connection to {address!r}"
        )

    def _blocked_getaddrinfo(
        host: Any,
        port: Any,
        family: int = 0,
        type: int = 0,  # noqa: A002
        proto: int = 0,
        flags: int = 0,
    ) -> Any:
        if _ALLOW_LOOPBACK and _is_loopback(str(host or "")):
            return _ORIGINAL_GETADDRINFO(host, port, family, type, proto, flags)
        _LOGGER.error("Blocked DNS lookup socket.getaddrinfo for %r", host)
        raise OfflineViolation(
            f"OCCI is strictly offline: blocked socket.getaddrinfo for {host!r}"
        )

    def _blocked_gethostbyname(hostname: str) -> str:
        if _ALLOW_LOOPBACK and _is_loopback(hostname):
            return _ORIGINAL_GETHOSTBYNAME(hostname)
        _LOGGER.error("Blocked DNS lookup socket.gethostbyname for %r", hostname)
        raise OfflineViolation(
            f"OCCI is strictly offline: blocked socket.gethostbyname for {hostname!r}"
        )

    def _blocked_gethostbyname_ex(
        hostname: str,
    ) -> tuple[str, list[str], list[str]]:
        if _ALLOW_LOOPBACK and _is_loopback(hostname):
            return _ORIGINAL_GETHOSTBYNAME_EX(hostname)
        _LOGGER.error("Blocked DNS lookup socket.gethostbyname_ex for %r", hostname)
        raise OfflineViolation(
            f"OCCI is strictly offline: blocked socket.gethostbyname_ex for {hostname!r}"
        )

    # Monkeypatch socket entry points before third-party modules run.
    socket.socket.connect = _blocked_connect  # type: ignore[method-assign, assignment]
    socket.socket.connect_ex = _blocked_connect_ex  # type: ignore[method-assign, assignment]
    socket.socket.sendto = _blocked_sendto  # type: ignore[method-assign, assignment]
    if _ORIGINAL_SENDMSG is not None:
        socket.socket.sendmsg = _blocked_sendmsg  # type: ignore[attr-defined]
    socket.create_connection = _blocked_create_connection  # type: ignore[assignment]
    socket.getaddrinfo = _blocked_getaddrinfo
    socket.gethostbyname = _blocked_gethostbyname
    socket.gethostbyname_ex = _blocked_gethostbyname_ex
    _install_asyncio_guard()
    if not _AUDIT_HOOK_INSTALLED:
        sys.addaudithook(_audit_hook)
        _AUDIT_HOOK_INSTALLED = True
    _GUARD_INSTALLED = True
    _LOGGER.info("Offline guard installed (allow_loopback=%s)", allow_loopback)


def _install_asyncio_guard() -> None:
    """Block async TCP/UDP connections (including Windows IOCP Proactor ConnectEx)."""

    async def _blocked_sock_connect(self: Any, sock: Any, address: Any) -> Any:
        if _ALLOW_LOOPBACK and _is_loopback(address):
            return await _ORIGINAL_ASYNC_SOCK_CONNECT(self, sock, address)
        _LOGGER.error("Blocked async BaseEventLoop.sock_connect to %r", address)
        raise OfflineViolation(
            f"OCCI is strictly offline: blocked async sock_connect to {address!r}"
        )

    async def _blocked_sock_sendto(
        self: Any, sock: Any, data: Any, address: Any
    ) -> Any:
        if _ALLOW_LOOPBACK and _is_loopback(address):
            return await _ORIGINAL_ASYNC_SOCK_SENDTO(self, sock, data, address)
        _LOGGER.error("Blocked async BaseEventLoop.sock_sendto to %r", address)
        raise OfflineViolation(
            f"OCCI is strictly offline: blocked async sock_sendto to {address!r}"
        )

    _asyncio_base_events.BaseEventLoop.sock_connect = _blocked_sock_connect  # type: ignore[method-assign]
    _asyncio_base_events.BaseEventLoop.sock_sendto = _blocked_sock_sendto  # type: ignore[method-assign]

    if _WINDOWS_PROACTOR_CLS is not None:
        if _ORIGINAL_PROACTOR_CONNECT is not None:

            def _blocked_proactor_connect(self: Any, conn: Any, address: Any) -> Any:
                if _ALLOW_LOOPBACK and _is_loopback(address):
                    return _ORIGINAL_PROACTOR_CONNECT(self, conn, address)
                _LOGGER.error("Blocked Windows IOCP Proactor connect to %r", address)
                raise OfflineViolation(
                    f"OCCI is strictly offline: blocked IOCP connect to {address!r}"
                )

            _WINDOWS_PROACTOR_CLS.connect = _blocked_proactor_connect

        if _ORIGINAL_PROACTOR_SENDTO is not None:

            def _blocked_proactor_sendto(
                self: Any, conn: Any, buf: Any, flags: int = 0, addr: Any = None
            ) -> Any:
                if _ALLOW_LOOPBACK and _is_loopback(addr):
                    return _ORIGINAL_PROACTOR_SENDTO(self, conn, buf, flags, addr)
                _LOGGER.error("Blocked Windows IOCP Proactor sendto to %r", addr)
                raise OfflineViolation(
                    f"OCCI is strictly offline: blocked IOCP sendto to {addr!r}"
                )

            _WINDOWS_PROACTOR_CLS.sendto = _blocked_proactor_sendto


def check_windows_firewall_rule(rule_name: str = _FIREWALL_RULE_NAME) -> bool | None:
    """In frozen Windows installs, verify the outbound firewall block rule exists."""
    if not getattr(sys, "frozen", False):
        return None
    netsh = shutil.which("netsh")
    if not netsh:
        return False
    try:
        proc = subprocess.run(  # nosec B603
            [netsh, "advfirewall", "firewall", "show", "rule", f"name={rule_name}"],
            capture_output=True,
            text=True,
            timeout=3,
            check=False,
        )
        return proc.returncode == 0 and rule_name.lower() in proc.stdout.lower()
    except (OSError, subprocess.SubprocessError) as exc:
        _LOGGER.warning(
            "Could not query Windows Firewall rule '%s': %s", rule_name, exc
        )
        return False
