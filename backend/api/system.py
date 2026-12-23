"""Health, dashboard, settings and REA integration endpoints."""

from __future__ import annotations

import sqlite3

from fastapi import APIRouter, Depends

from backend import __version__
from backend.core.config import APP_NAME, COMPANY, TAGLINE
from backend.core.database import get_db, get_settings, write_setting
from backend.core.errors import ValidationError
from backend.schemas.api import ReaExportIn, SettingsPatch
from backend.services import store
from backend.services.rea_adapter import export_bundle, rea_status

router = APIRouter()


@router.get("/health")
def health() -> dict:
    return {
        "status": "ok",
        "name": APP_NAME,
        "company": COMPANY,
        "version": __version__,
        "tagline": TAGLINE,
    }


def _dashboard(conn: sqlite3.Connection) -> dict:
    def count(sql: str) -> int:
        return int(conn.execute(sql).fetchone()[0])

    method_rows = conn.execute(
        "SELECT method, COUNT(*) AS n FROM endpoints GROUP BY method ORDER BY n DESC, method"
    ).fetchall()
    host_rows = conn.execute(
        "SELECT host, COUNT(*) AS n FROM endpoints GROUP BY host ORDER BY n DESC, host LIMIT 6"
    ).fetchall()
    auth_counts: dict[str, int] = {}
    for row in conn.execute("SELECT auth FROM endpoints"):
        auth = store._loads(row["auth"], {})  # noqa: SLF001 - shared JSON helper
        scheme = auth.get("scheme", "none") if isinstance(auth, dict) else "none"
        auth_counts[scheme] = auth_counts.get(scheme, 0) + 1

    counts = {
        "endpoints": count("SELECT COUNT(*) FROM endpoints"),
        "hosts": count("SELECT COUNT(DISTINCT host) FROM endpoints"),
        "saved_endpoints": count("SELECT COUNT(*) FROM endpoints WHERE saved = 1"),
        "imports": count("SELECT COUNT(*) FROM sources"),
        "collections": count("SELECT COUNT(*) FROM collections"),
        "saved_requests": count("SELECT COUNT(*) FROM saved_requests"),
        "history": count("SELECT COUNT(*) FROM history"),
    }
    return {
        "counts": counts,
        "has_data": counts["endpoints"] > 0,
        "methods": [{"method": row["method"], "count": row["n"]} for row in method_rows],
        "hosts": [{"host": row["host"], "count": row["n"]} for row in host_rows],
        "auth_schemes": [
            {"scheme": scheme, "count": total}
            for scheme, total in sorted(auth_counts.items(), key=lambda pair: (-pair[1], pair[0]))
        ],
        "recent_imports": store.list_sources(conn, 5),
        "recent_history": store.list_history(conn, 6)["items"],
        "settings": get_settings(conn),
    }


@router.get("/dashboard")
def dashboard(conn: sqlite3.Connection = Depends(get_db)) -> dict:
    return _dashboard(conn)


@router.get("/settings")
def read_settings(conn: sqlite3.Connection = Depends(get_db)) -> dict:
    return {"settings": get_settings(conn)}


@router.put("/settings")
def update_settings(patch: SettingsPatch, conn: sqlite3.Connection = Depends(get_db)) -> dict:
    current = get_settings(conn)
    changed: list[str] = []

    if patch.allow_private_network is not None:
        enabling = patch.allow_private_network and not current["allow_private_network"]
        if enabling and not patch.confirm_private_network:
            raise ValidationError(
                "Enabling private network testing requires explicit confirmation. "
                "Only enable it for hosts and networks you own or are authorized to test."
            )
        if patch.allow_private_network != current["allow_private_network"]:
            write_setting(conn, "allow_private_network", "1" if patch.allow_private_network else "0")
            changed.append("allow_private_network")
    if patch.request_timeout is not None and abs(patch.request_timeout - current["request_timeout"]) > 1e-9:
        write_setting(conn, "request_timeout", str(patch.request_timeout))
        changed.append("request_timeout")
    if patch.max_response_bytes is not None and patch.max_response_bytes != current["max_response_bytes"]:
        write_setting(conn, "max_response_bytes", str(patch.max_response_bytes))
        changed.append("max_response_bytes")

    return {"settings": get_settings(conn), "changed": changed}


@router.get("/rea/status")
def rea_integration_status() -> dict:
    return rea_status()


@router.post("/rea/export")
def rea_export(payload: ReaExportIn, conn: sqlite3.Connection = Depends(get_db)) -> dict:
    rows = store.endpoint_rows_for_export(conn, endpoint_ids=payload.endpoint_ids, host=payload.host)
    if not rows:
        raise ValidationError("No endpoints match this export filter. Import a capture first.")
    endpoints = [store.endpoint_detail(row) for row in rows]
    result = export_bundle(endpoints, host=payload.host, endpoint_ids=payload.endpoint_ids)
    return result
