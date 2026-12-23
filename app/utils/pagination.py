"""Pagination query parsing and metadata envelope."""

from __future__ import annotations

import math
from typing import Tuple

from flask import Request


def parse_pagination(request: Request, default_limit: int = 20, max_limit: int = 100) -> Tuple[int, int, int]:
    """Return (page, limit, skip) clamped to safe positive integers."""
    try:
        page = int(request.args.get("page", 1))
    except (TypeError, ValueError):
        page = 1
    try:
        limit = int(request.args.get("limit", default_limit))
    except (TypeError, ValueError):
        limit = default_limit

    page = max(1, page)
    limit = max(1, min(max_limit, limit))
    skip = (page - 1) * limit
    return page, limit, skip


def pagination_meta(page: int, limit: int, total: int) -> dict:
    return {
        "page": page,
        "limit": limit,
        "total": total,
        "total_pages": max(1, math.ceil(total / limit)) if limit > 0 else 1,
        "has_next": (page * limit) < total,
        "has_prev": page > 1,
    }
