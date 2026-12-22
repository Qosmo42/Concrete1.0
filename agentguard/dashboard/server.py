"""Read-only FastAPI server for the Agentguard replay dashboard."""

from __future__ import annotations

from dataclasses import asdict
from pathlib import Path
from typing import Any

from fastapi import FastAPI, Query
from fastapi.responses import HTMLResponse

from agentguard.logger import AuditLogger

STATIC_INDEX = Path(__file__).resolve().parent / "static" / "index.html"


def create_app(db_path: str | Path | None = None) -> FastAPI:
    """Create the read-only FastAPI replay dashboard application."""
    app = FastAPI(title="Agentguard Replay Dashboard", version="0.1.0")
    logger = AuditLogger(db_path=db_path)

    @app.get("/", response_class=HTMLResponse)
    def index() -> HTMLResponse:
        return HTMLResponse(content=STATIC_INDEX.read_text(encoding="utf-8"))

    @app.get("/api/stats")
    def get_stats() -> dict[str, int]:
        return logger.stats()

    @app.get("/api/sessions")
    def get_sessions() -> list[dict[str, Any]]:
        return logger.sessions()

    @app.get("/api/entries")
    def get_entries(
        decision: str | None = Query(default=None, description="allow | ask | block"),
        session_id: str | None = Query(default=None),
        q: str | None = Query(default=None),
        limit: int = Query(default=200, ge=1, le=1000),
    ) -> list[dict[str, Any]]:
        entries = logger.query(
            decision=decision if decision in ("allow", "ask", "block") else None,
            session_id=session_id or None,
            search=q or None,
            limit=limit,
        )
        return [asdict(entry) for entry in entries]

    return app
