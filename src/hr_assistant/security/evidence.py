"""Deterministic evidence and citation validation guards before/after LLM synthesis."""

from __future__ import annotations

import sqlite3
from typing import Any

from hr_assistant.security.authorization import Authorizer, allowlisted_columns
from hr_assistant.security.identity import AuthorizationError, Identity


_TIER_RANK = {"ALL": 0, "MGR": 1, "HR": 2}
_REQUIRED_HANDBOOK_METADATA = frozenset(
    {
        "document_id",
        "document_title",
        "document_version",
        "effective_date",
        "chapter_number",
        "chapter_title",
        "section_title",
        "policy_id",
        "page_number",
        "pdf_page_index",
        "source_file",
        "access_tier",
    }
)


def validate_handbook_evidence(
    db: sqlite3.Connection,
    identity: Identity,
    evidence: list[dict[str, Any]],
    sources: list[dict[str, Any]],
) -> None:
    """Verify handbook chunks and citations match authorized tiers and SQLite metadata."""
    auth = Authorizer(db)
    allowed_tiers = auth.handbook_tiers(identity)
    chapters = {
        str(r[0]): (str(r[1]), str(r[2]))
        for r in db.execute("SELECT chapter_no, title, access_tier FROM handbook_chapters")
    }
    sections = {
        str(r[0]): (str(r[1]), str(r[2]))
        for r in db.execute("SELECT policy_id, chapter_no, access_tier FROM handbook_sections")
    }

    for item in evidence:
        if not isinstance(item.get("text"), str) or not isinstance(item.get("metadata"), dict):
            raise AuthorizationError("Handbook evidence item is malformed")
        meta = item["metadata"]
        if not _REQUIRED_HANDBOOK_METADATA <= meta.keys():
            raise AuthorizationError("Handbook evidence metadata is incomplete")
        if meta.get("access_tier") not in allowed_tiers:
            raise AuthorizationError("Handbook evidence exceeds caller access tier")
        chapter = chapters.get(str(meta.get("chapter_number")))
        if chapter is None or meta.get("chapter_title") != chapter[0]:
            raise AuthorizationError("Handbook chapter metadata is inconsistent")
        policy_id = str(meta.get("policy_id"))
        required_tiers = [chapter[1]]
        if policy_id != "unmatched":
            sec = sections.get(policy_id)
            if sec is None or sec[0] != str(meta.get("chapter_number")):
                raise AuthorizationError("Handbook policy ownership is inconsistent")
            required_tiers.append(sec[1])
        if any(_TIER_RANK.get(str(meta["access_tier"]), -1) < _TIER_RANK.get(t, 99) for t in required_tiers):
            raise AuthorizationError("Handbook evidence tier is weaker than SQLite metadata")

    handbook_sources = [s for s in sources if s.get("kind") == "handbook"]
    if len(handbook_sources) != len(evidence):
        raise AuthorizationError("Handbook evidence and citation counts do not match")
    for item, source in zip(evidence, handbook_sources):
        source_meta = {k: v for k, v in source.items() if k not in {"kind", "excerpt"}}
        # Normalize optional printed_page_number when None vs omitted in Chroma metadata.
        norm_source = {k: v for k, v in source_meta.items() if not (k == "printed_page_number" and v is None)}
        norm_item = {k: v for k, v in item["metadata"].items() if not (k == "printed_page_number" and v is None)}
        if norm_source != norm_item:
            raise AuthorizationError("Handbook citation metadata does not match retrieved evidence")


def validate_database_records(
    db: sqlite3.Connection,
    identity: Identity,
    table: str,
    records: list[dict[str, Any]],
) -> None:
    """Verify returned database records do not violate role scope or column allowlists."""
    auth = Authorizer(db)
    if table == "payroll":
        auth.require_payroll_access(identity, identity.employee_id)
        for row in records:
            if "employee_id" in row and row["employee_id"] != identity.employee_id:
                raise AuthorizationError("Payroll evidence contains another employee's record")
        return

    scope, allowed = auth.require(identity, table)
    allowlist = allowlisted_columns(allowed)
    if allowlist:
        for row in records:
            extra = {str(k).lower() for k in row.keys()} - allowlist - {"_source_table"}
            if extra:
                raise AuthorizationError(f"Database evidence exposes non-allowlisted columns: {sorted(extra)}")

    if scope in {"own", "directory_columns_only"}:
        for row in records:
            if "employee_id" in row and row["employee_id"] != identity.employee_id:
                raise AuthorizationError("Database evidence contains another employee's record")
    elif scope == "direct_reports":
        permitted = set(identity.direct_report_ids) | {identity.employee_id}
        for row in records:
            if "employee_id" in row and row["employee_id"] not in permitted:
                raise AuthorizationError("Database evidence contains a non-report employee record")
