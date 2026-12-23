"""Request Builder endpoints: execute requests and browse request history."""

from __future__ import annotations

import sqlite3

from fastapi import APIRouter, Depends, Query

from backend.core.database import get_db, get_settings
from backend.models.entities import RequestSpec
from backend.services import store
from backend.services.http_client import execute_and_record

router = APIRouter()


@router.post("/requests/execute")
def execute_request_endpoint(spec: RequestSpec, conn: sqlite3.Connection = Depends(get_db)) -> dict:
    settings = get_settings(conn)
    result = execute_and_record(
        conn,
        spec,
        allow_private=settings["allow_private_network"],
        timeout=settings["request_timeout"],
        max_response_bytes=settings["max_response_bytes"],
    )
    return result.model_dump()


@router.get("/history")
def list_history(
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    conn: sqlite3.Connection = Depends(get_db),
) -> dict:
    return store.list_history(conn, limit=limit, offset=offset)


@router.delete("/history")
def clear_history(conn: sqlite3.Connection = Depends(get_db)) -> dict:
    return store.clear_history(conn)


@router.get("/history/{history_id}")
def get_history(history_id: int, conn: sqlite3.Connection = Depends(get_db)) -> dict:
    return store.history_out(store.get_history_row(conn, history_id), detail=True)


@router.delete("/history/{history_id}")
def delete_history(history_id: int, conn: sqlite3.Connection = Depends(get_db)) -> dict:
    return store.delete_history_entry(conn, history_id)
