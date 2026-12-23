"""Generators: documentation (OpenAPI 3.1 / Markdown), client code and response comparison."""

from __future__ import annotations

import sqlite3

from fastapi import APIRouter, Depends

from backend.core.database import get_db
from backend.core.errors import ValidationError
from backend.schemas.api import CodegenIn, CompareIn, DocsIn
from backend.services import store
from backend.services.code_generator import generate_client
from backend.services.comparison import compare_documents
from backend.services.docs_generator import generate_docs

router = APIRouter()


@router.post("/docs/generate")
def generate_documentation(payload: DocsIn, conn: sqlite3.Connection = Depends(get_db)) -> dict:
    rows = store.endpoint_rows_for_export(conn, endpoint_ids=payload.endpoint_ids, host=payload.host)
    endpoints = [store.endpoint_detail(row) for row in rows]
    return generate_docs(
        endpoints,
        title=payload.title,
        version=payload.version,
        description=payload.description,
        fmt=payload.format,
    )


@router.post("/codegen")
def generate_code(payload: CodegenIn) -> dict:
    try:
        return generate_client(payload.language, payload.name, payload.mode, payload.requests)
    except ValueError as exc:
        raise ValidationError(str(exc)) from exc


@router.post("/compare")
def compare_responses(payload: CompareIn) -> dict:
    return compare_documents(payload.left, payload.right)
