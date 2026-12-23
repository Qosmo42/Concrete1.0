"""Unit tests for the runtime offline socket guard."""

from __future__ import annotations

import socket
import subprocess
import sys
from pathlib import Path
from typing import Any

import pytest

import occi.system.offline_guard as offline_guard

ROOT_DIR = Path(__file__).resolve().parent.parent


def _run_python(snippet: str) -> subprocess.CompletedProcess[str]:
    """Run a small Python snippet in a clean subprocess so socket state is isolated."""
    return subprocess.run(
        [sys.executable, "-c", snippet],
        cwd=ROOT_DIR,
        capture_output=True,
        text=True,
        check=False,
    )


def _restore_socket_state(monkeypatch: pytest.MonkeyPatch) -> None:
    """Snapshot and restore socket monkeypatches cleanly after in-process guard tests."""
    monkeypatch.setattr(socket.socket, "connect", socket.socket.connect)
    monkeypatch.setattr(socket.socket, "connect_ex", socket.socket.connect_ex)
    monkeypatch.setattr(socket.socket, "sendto", socket.socket.sendto)
    if hasattr(socket.socket, "sendmsg"):
        monkeypatch.setattr(socket.socket, "sendmsg", socket.socket.sendmsg)
    monkeypatch.setattr(socket, "create_connection", socket.create_connection)
    monkeypatch.setattr(socket, "getaddrinfo", socket.getaddrinfo)
    monkeypatch.setattr(socket, "gethostbyname", socket.gethostbyname)
    monkeypatch.setattr(socket, "gethostbyname_ex", socket.gethostbyname_ex)
    monkeypatch.setattr(
        offline_guard, "_ORIGINAL_CONNECT", offline_guard._ORIGINAL_CONNECT
    )
    monkeypatch.setattr(
        offline_guard, "_ORIGINAL_CONNECT_EX", offline_guard._ORIGINAL_CONNECT_EX
    )
    monkeypatch.setattr(
        offline_guard, "_ORIGINAL_SENDTO", offline_guard._ORIGINAL_SENDTO
    )
    monkeypatch.setattr(
        offline_guard, "_ORIGINAL_SENDMSG", offline_guard._ORIGINAL_SENDMSG
    )
    monkeypatch.setattr(
        offline_guard,
        "_ORIGINAL_CREATE_CONNECTION",
        offline_guard._ORIGINAL_CREATE_CONNECTION,
    )
    monkeypatch.setattr(
        offline_guard, "_ORIGINAL_GETADDRINFO", offline_guard._ORIGINAL_GETADDRINFO
    )
    monkeypatch.setattr(
        offline_guard, "_ORIGINAL_GETHOSTBYNAME", offline_guard._ORIGINAL_GETHOSTBYNAME
    )
    monkeypatch.setattr(
        offline_guard,
        "_ORIGINAL_GETHOSTBYNAME_EX",
        offline_guard._ORIGINAL_GETHOSTBYNAME_EX,
    )
    monkeypatch.setattr(
        offline_guard, "_GUARD_INSTALLED", offline_guard._GUARD_INSTALLED
    )
    monkeypatch.setattr(offline_guard, "_ALLOW_LOOPBACK", offline_guard._ALLOW_LOOPBACK)
    import asyncio.base_events as _ab

    monkeypatch.setattr(
        _ab.BaseEventLoop, "sock_connect", _ab.BaseEventLoop.sock_connect
    )
    monkeypatch.setattr(_ab.BaseEventLoop, "sock_sendto", _ab.BaseEventLoop.sock_sendto)
    if offline_guard._WINDOWS_PROACTOR_CLS is not None:
        monkeypatch.setattr(
            offline_guard._WINDOWS_PROACTOR_CLS,
            "connect",
            offline_guard._WINDOWS_PROACTOR_CLS.connect,
        )
        monkeypatch.setattr(
            offline_guard._WINDOWS_PROACTOR_CLS,
            "sendto",
            offline_guard._WINDOWS_PROACTOR_CLS.sendto,
        )


def test_offline_guard_blocks_all_socket_methods() -> None:
    """socket.connect, connect_ex, create_connection, and loopback all raise OfflineViolation."""
    code = """
import socket
from occi.system.offline_guard import (
    OfflineViolation,
    install_offline_guard,
    is_offline_guard_installed,
)

install_offline_guard(allow_loopback=False)
assert is_offline_guard_installed()

for fn in (
    lambda: socket.socket().connect(("8.8.8.8", 80)),
    lambda: socket.socket().connect_ex(("1.1.1.1", 443)),
    lambda: socket.create_connection(("example.com", 80), timeout=1),
    lambda: socket.create_connection(("127.0.0.1", 9), timeout=1),
):
    try:
        fn()
    except OfflineViolation:
        pass
    else:
        raise AssertionError("Expected OfflineViolation")
print("OK")
"""
    proc = _run_python(code)
    assert proc.returncode == 0, proc.stderr
    assert "OK" in proc.stdout


def test_offline_guard_in_process_strict_and_loopback_modes(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """In-process guard checks host extraction, connect/connect_ex/create_connection, and loopback."""
    _restore_socket_state(monkeypatch)
    monkeypatch.setattr(offline_guard, "_GUARD_INSTALLED", False)

    # Start a local loopback TCP listener before locking down outbound sockets.
    server = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    server.bind(("127.0.0.1", 0))
    server.listen(4)
    port = int(server.getsockname()[1])

    try:
        # Strict mode blocks external and loopback connections + invalid addresses.
        offline_guard.install_offline_guard(allow_loopback=False)
        assert offline_guard.is_offline_guard_installed() is True
        # Idempotent repeat call keeps guard installed without double-wrapping.
        offline_guard.install_offline_guard(allow_loopback=False)

        with pytest.raises(offline_guard.OfflineViolation):
            socket.socket().connect(("8.8.8.8", 80))
        with pytest.raises(offline_guard.OfflineViolation):
            socket.socket().connect_ex(("1.1.1.1", 443))
        with pytest.raises(offline_guard.OfflineViolation):
            socket.create_connection(("example.com", 80), timeout=0.5)
        with pytest.raises(offline_guard.OfflineViolation):
            socket.socket().connect(("127.0.0.1", port))
        with pytest.raises(offline_guard.OfflineViolation):
            socket.socket().connect(("", 0))  # type: ignore[arg-type]

        # Re-install with allow_loopback=True from pristine state via monkeypatch.
        monkeypatch.undo()
        _restore_socket_state(monkeypatch)
        monkeypatch.setattr(offline_guard, "_GUARD_INSTALLED", False)
        offline_guard.install_offline_guard(allow_loopback=True)

        with pytest.raises(offline_guard.OfflineViolation):
            socket.socket().connect(("8.8.8.8", 80))
        with pytest.raises(offline_guard.OfflineViolation):
            socket.socket().connect_ex(("8.8.4.4", 443))
        with pytest.raises(offline_guard.OfflineViolation):
            socket.create_connection(("example.com", 80), timeout=0.5)

        s1 = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        s1.connect(("127.0.0.1", port))
        s1.close()

        s2 = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        err = s2.connect_ex(("127.0.0.1", port))
        assert err == 0
        s2.close()

        s3 = socket.create_connection(("127.0.0.1", port), timeout=1.0)
        s3.close()

        # Verify helper edge cases directly.
        assert offline_guard._extract_host(("localhost", 8080)) == "localhost"
        assert offline_guard._extract_host(("::1", 8080, 0, 0)) == "::1"
        bad_addr: Any = 12345
        assert offline_guard._extract_host(bad_addr) == ""
        assert offline_guard._is_loopback("") is False
        assert offline_guard._is_loopback("fe80::1%eth0") is False
        assert offline_guard._is_loopback("::1") is True
        assert offline_guard._is_loopback("localhost") is True
        assert offline_guard._is_loopback("127.0.0.42") is True
        assert offline_guard._is_loopback("127.0.0.1.evil.com") is False
        assert offline_guard._is_loopback("0.0.0.0") is False
        assert offline_guard._is_loopback("10.0.0.1") is False

        # UDP sendto and DNS lookups to non-loopback destinations raise OfflineViolation.
        with pytest.raises(offline_guard.OfflineViolation):
            socket.socket(socket.AF_INET, socket.SOCK_DGRAM).sendto(
                b"hi", ("8.8.8.8", 53)
            )
        with pytest.raises(offline_guard.OfflineViolation):
            socket.getaddrinfo("example.com", 443)
        with pytest.raises(offline_guard.OfflineViolation):
            socket.gethostbyname("example.com")
        with pytest.raises(offline_guard.OfflineViolation):
            socket.gethostbyname_ex("example.com")

        # Loopback UDP & DNS succeed when allow_loopback=True.
        assert socket.gethostbyname("127.0.0.1") == "127.0.0.1"
        assert socket.gethostbyname_ex("127.0.0.1")[0]
        assert socket.getaddrinfo("127.0.0.1", port)
        udp = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        assert udp.sendto(b"ok", ("127.0.0.1", port)) == 2
        udp.close()

        # In-process async/IOCP external connection & UDP sendto block immediately,
        # while loopback succeeds when allow_loopback=True.
        import asyncio

        async def _async_checks() -> None:
            loop = asyncio.get_running_loop()
            s_tcp = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            s_tcp.setblocking(False)
            try:
                with pytest.raises(offline_guard.OfflineViolation):
                    await loop.sock_connect(s_tcp, ("8.8.8.8", 80))
                await loop.sock_connect(s_tcp, ("127.0.0.1", port))
            finally:
                s_tcp.close()

            s_udp = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            s_udp.setblocking(False)
            try:
                with pytest.raises(offline_guard.OfflineViolation):
                    await loop.sock_sendto(s_udp, b"x", ("8.8.8.8", 53))
                sent = await loop.sock_sendto(s_udp, b"hi", ("127.0.0.1", port))
                assert sent == 2
            finally:
                s_udp.close()

        asyncio.run(_async_checks())

        if offline_guard._WINDOWS_PROACTOR_CLS is not None:
            proactor = offline_guard._WINDOWS_PROACTOR_CLS()
            with pytest.raises(offline_guard.OfflineViolation):
                proactor.connect(None, ("8.8.8.8", 80))
            with pytest.raises(offline_guard.OfflineViolation):
                proactor.sendto(None, b"x", 0, ("8.8.8.8", 53))

        # Verify audit hook branches directly (installed & uninstalled).
        with pytest.raises(offline_guard.OfflineViolation):
            offline_guard._audit_hook("urllib.Request", ("http://example.com",))
        with pytest.raises(offline_guard.OfflineViolation):
            offline_guard._audit_hook("socket.connect", (None, ("8.8.8.8", 80)))
        with pytest.raises(offline_guard.OfflineViolation):
            offline_guard._audit_hook("socket.getaddrinfo", ("example.com", 80))
        offline_guard._audit_hook("socket.connect", (None, ("127.0.0.1", port)))
        offline_guard._audit_hook("socket.getaddrinfo", ("localhost", 80))
        monkeypatch.setattr(offline_guard, "_GUARD_INSTALLED", False)
        offline_guard._audit_hook("urllib.Request", ("http://example.com",))
    finally:
        server.close()


def test_p43_udp_dns_asyncio_urllib_and_dynamic_ast_scan(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """P4.3: Async/UDP/DNS/urllib/audit hook block at runtime and AST scanner flags dynamic imports."""
    code_strict = """
import urllib.request
import socket
from occi.system.offline_guard import OfflineViolation, install_offline_guard

install_offline_guard(allow_loopback=False)

for fn in (
    lambda: socket.socket(socket.AF_INET, socket.SOCK_DGRAM).sendto(b"x", ("1.1.1.1", 53)),
    lambda: socket.getaddrinfo("example.org", 80),
    lambda: socket.gethostbyname("example.org"),
    lambda: urllib.request.urlopen("http://example.org", timeout=1),
):
    try:
        fn()
    except OfflineViolation:
        pass
    else:
        raise AssertionError("Expected OfflineViolation")
print("STRICT_OK")
"""
    proc_strict = _run_python(code_strict)
    assert proc_strict.returncode == 0, proc_strict.stderr
    assert "STRICT_OK" in proc_strict.stdout

    # With allow_loopback=True (so Windows ProactorEventLoop socketpair can start),
    # async outbound connections to external hosts are still blocked with OfflineViolation.
    code_async = """
import asyncio
from occi.system.offline_guard import OfflineViolation, install_offline_guard

install_offline_guard(allow_loopback=True)

async def _async_probe():
    try:
        await asyncio.open_connection("8.8.8.8", 80)
    except OfflineViolation:
        return "ASYNC_BLOCKED"
    raise AssertionError("asyncio.open_connection was not blocked")

assert asyncio.run(_async_probe()) == "ASYNC_BLOCKED"
print("ASYNC_OK")
"""
    proc_async = _run_python(code_async)
    assert proc_async.returncode == 0, proc_async.stderr
    assert "ASYNC_OK" in proc_async.stdout

    # Verify Windows firewall rule check handles non-frozen and frozen installs cleanly.
    assert offline_guard.check_windows_firewall_rule() is None
    monkeypatch.setattr(offline_guard.sys, "frozen", True, raising=False)
    monkeypatch.setattr(offline_guard.shutil, "which", lambda _name: None)
    assert offline_guard.check_windows_firewall_rule() is False
    monkeypatch.setattr(
        offline_guard.shutil, "which", lambda _name: "C:\\Windows\\System32\\netsh.exe"
    )
    monkeypatch.setattr(
        offline_guard.subprocess,
        "run",
        lambda *a, **kw: subprocess.CompletedProcess(
            a[0], 0, stdout="Rule Name: OCCI Offline Outbound Block\n", stderr=""
        ),
    )
    assert offline_guard.check_windows_firewall_rule() is True
    monkeypatch.setattr(
        offline_guard.subprocess,
        "run",
        lambda *a, **kw: (_ for _ in ()).throw(OSError("netsh failed")),
    )
    assert offline_guard.check_windows_firewall_rule() is False

    # Verify AST scanner flags importlib.import_module and __import__ as well as app.py.
    from tools.verify_offline import scan_files

    bad = tmp_path / "bad.py"
    bad.write_text(
        "import importlib\nimportlib.import_module('httpx')\n__import__('requests')\n",
        encoding="utf-8",
    )
    findings = scan_files([bad], root_dir=tmp_path)
    mods = {f.module_name for f in findings}
    assert "httpx (dynamic)" in mods
    assert "requests (dynamic)" in mods
