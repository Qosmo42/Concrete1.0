from __future__ import annotations

import sqlalchemy as sa
from pgvector.sqlalchemy import Vector
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.sql.type_api import TypeEngine

DEFAULT_EMBEDDING_DIMENSIONS = 1536


def json_type() -> TypeEngine[object]:
    """JSONB on PostgreSQL and portable JSON elsewhere (notably SQLite tests)."""

    return sa.JSON().with_variant(JSONB(), "postgresql")


def vector_type(
    dimensions: int = DEFAULT_EMBEDDING_DIMENSIONS,
) -> TypeEngine[object]:
    """pgvector on PostgreSQL and JSON on SQLite/other test dialects."""

    return sa.JSON().with_variant(Vector(dimensions), "postgresql")
