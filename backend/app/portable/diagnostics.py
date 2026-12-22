from __future__ import annotations

import asyncio
import json
import os
import platform
import shutil
import socket
import sys
from dataclasses import asdict, dataclass
from datetime import UTC, datetime

import sqlalchemy as sa

from app.core.config import Settings
from app.db.database import Database
from app.portable.errors import PortableAuthorizationError
from app.portable.runtime import PortableRuntimeGuard
from app.release import MIGRATION_REVISION


@dataclass(frozen=True, slots=True)
class DiagnosticCheck:
    name: str
    status: str
    code: str | None = None


@dataclass(frozen=True, slots=True)
class DiagnosticReport:
    status: str
    checked_at: str
    checks: tuple[DiagnosticCheck, ...]

    def as_dict(self) -> dict[str, object]:
        return {
            "status": self.status,
            "checked_at": self.checked_at,
            "checks": [asdict(item) for item in self.checks],
        }


def _webview2_available() -> bool:
    if sys.platform != "win32":
        return False
    try:
        import winreg

        roots = (winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE)
        keys = (
            r"SOFTWARE\Microsoft\EdgeUpdate\Clients",
            r"SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients",
        )
        for root in roots:
            for key in keys:
                try:
                    with winreg.OpenKey(root, key) as clients:
                        index = 0
                        while True:
                            try:
                                child = winreg.EnumKey(clients, index)
                            except OSError:
                                break
                            index += 1
                            try:
                                with winreg.OpenKey(clients, child) as client:
                                    name = str(winreg.QueryValueEx(client, "name")[0])
                                    version = str(winreg.QueryValueEx(client, "pv")[0])
                                if "webview2" in name.casefold() and version not in {"", "0.0.0.0"}:
                                    return True
                            except OSError:
                                continue
                except OSError:
                    continue
    except (ImportError, OSError):
        return False
    return False


def _port_available(host: str, port: int) -> bool:
    family = socket.AF_INET6 if ":" in host else socket.AF_INET
    with socket.socket(family, socket.SOCK_STREAM) as sock:
        try:
            sock.bind((host, port))
        except OSError:
            return False
    return True


def _pid_running(pid: int) -> bool:
    if pid <= 0:
        return False
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    except OSError:
        return False
    return True


async def _database_checks(settings: Settings) -> list[DiagnosticCheck]:
    database = Database(settings.database_url, echo=False)
    checks: list[DiagnosticCheck] = []
    try:
        database_ok = await database.ping()
        checks.append(
            DiagnosticCheck(
                "postgresql",
                "ok" if database_ok else "error",
                None if database_ok else "DATABASE_UNAVAILABLE",
            )
        )
        if not database_ok:
            return checks + [
                DiagnosticCheck("pgvector", "blocked", "DATABASE_UNAVAILABLE"),
                DiagnosticCheck("database_migration", "blocked", "DATABASE_UNAVAILABLE"),
            ]
        async with database.engine.connect() as connection:
            if connection.dialect.name == "postgresql":
                pgvector = await connection.scalar(
                    sa.text("SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname='vector')")
                )
            else:
                pgvector = False
            revision = None
            try:
                revision = await connection.scalar(
                    sa.text("SELECT version_num FROM alembic_version")
                )
            except sa.exc.SQLAlchemyError:
                pass
        checks.append(
            DiagnosticCheck(
                "pgvector",
                "ok" if pgvector else "error",
                None if pgvector else "PGVECTOR_UNAVAILABLE",
            )
        )
        checks.append(
            DiagnosticCheck(
                "database_migration",
                "ok" if revision == MIGRATION_REVISION else "error",
                None if revision == MIGRATION_REVISION else "DATABASE_MIGRATION_REQUIRED",
            )
        )
        return checks
    finally:
        await database.dispose()


async def run_portable_diagnostics(
    *,
    settings: Settings,
    guard: PortableRuntimeGuard,
    api_host: str = "127.0.0.1",
    api_port: int = 8000,
    check_database: bool = True,
) -> DiagnosticReport:
    checks: list[DiagnosticCheck] = [
        DiagnosticCheck(
            "windows_version",
            "ok" if sys.platform == "win32" and bool(platform.release()) else "error",
            None if sys.platform == "win32" else "WINDOWS_REQUIRED",
        ),
        DiagnosticCheck(
            "system_architecture",
            "ok" if platform.machine().lower() in {"amd64", "x86_64", "arm64"} else "error",
            None
            if platform.machine().lower() in {"amd64", "x86_64", "arm64"}
            else "UNSUPPORTED_ARCHITECTURE",
        ),
        DiagnosticCheck(
            "webview2",
            "ok" if _webview2_available() else "error",
            None if _webview2_available() else "WEBVIEW2_MISSING",
        ),
        DiagnosticCheck(
            "postgresql_client",
            "ok" if shutil.which("psql") else "warning",
            None if shutil.which("psql") else "POSTGRESQL_CLIENT_MISSING",
        ),
    ]
    port_available = _port_available(api_host, api_port)
    checks.append(
        DiagnosticCheck(
            "api_port",
            "ok" if port_available else "error",
            None if port_available else "PORT_IN_USE",
        )
    )
    try:
        await asyncio.to_thread(guard.validate_now)
        guard.apply_storage_paths()
        paths = guard.paths
        if settings.runtime_mode == "usb_license" and paths is not None:
            paths.assert_data_writable()
        checks.extend(
            [
                DiagnosticCheck("usb_authorization", "ok"),
                DiagnosticCheck("app_integrity", "ok"),
                DiagnosticCheck("data_directory_write", "ok"),
            ]
        )
    except PortableAuthorizationError as exc:
        checks.extend(
            [
                DiagnosticCheck("usb_authorization", "error", exc.code),
                DiagnosticCheck("app_integrity", "blocked", exc.code),
                DiagnosticCheck("data_directory_write", "blocked", exc.code),
            ]
        )
    now = datetime.now(UTC)
    time_reasonable = 2024 <= now.year <= 2100
    checks.append(
        DiagnosticCheck(
            "system_time",
            "ok" if time_reasonable else "error",
            None if time_reasonable else "SYSTEM_TIME_INVALID",
        )
    )
    checks.extend(
        [
            DiagnosticCheck(
                "asr_configuration",
                "ok"
                if settings.asr_provider == "disabled"
                or (
                    settings.effective_mimo_api_key
                    if settings.asr_provider == "xiaomi_mimo"
                    else settings.asr_api_key
                )
                is not None
                else "error",
                None
                if settings.asr_provider == "disabled"
                or (
                    settings.effective_mimo_api_key
                    if settings.asr_provider == "xiaomi_mimo"
                    else settings.asr_api_key
                )
                is not None
                else "ASR_NOT_CONFIGURED",
            ),
            DiagnosticCheck(
                "model_configuration",
                "ok"
                if settings.model_provider == "disabled"
                or settings.effective_model_api_key is not None
                else "error",
                None
                if settings.model_provider == "disabled"
                or settings.effective_model_api_key is not None
                else "MODEL_PROVIDER_UNAVAILABLE",
            ),
        ]
    )
    if check_database:
        checks.extend(await _database_checks(settings))
    worker_pid_file = guard.paths.product_root / "runtime/pids/worker.pid" if guard.paths else None
    duplicate = False
    if worker_pid_file is not None and worker_pid_file.is_file():
        try:
            pid = int(worker_pid_file.read_text(encoding="ascii").strip())
            duplicate = pid != os.getpid() and _pid_running(pid)
        except (OSError, ValueError):
            duplicate = True
    checks.append(
        DiagnosticCheck(
            "worker_duplicate",
            "error" if duplicate else "ok",
            "WORKER_ALREADY_RUNNING" if duplicate else None,
        )
    )
    failed = any(item.status in {"error", "blocked"} for item in checks)
    return DiagnosticReport(
        status="error" if failed else "ok",
        checked_at=now.isoformat(),
        checks=tuple(checks),
    )


def safe_diagnostic_json(report: DiagnosticReport) -> str:
    """The schema intentionally has no values capable of carrying secrets or paths."""

    return json.dumps(report.as_dict(), ensure_ascii=False, sort_keys=True)
