"""Controlled CrewAI handbook tools backed by the Phase 5 RAG interface."""

from __future__ import annotations

import json
from pathlib import Path
import re
from typing import Type

from crewai.tools import BaseTool
from pydantic import BaseModel, Field, PrivateAttr

from hr_assistant.database import HRRepository, connect
from hr_assistant.rag.interface import (
    HandbookRetrieverProtocol,
    HandbookRetrieverUnavailableError,
)
from hr_assistant.security import AuthorizationError, Authorizer, Identity


_POLICY_ID_RE = re.compile(r"^DFS-[A-Z]+-[A-Z0-9]+(?:\.\d+)*$")


class HandbookSearchInput(BaseModel):
    query: str = Field(..., min_length=2, max_length=500, description="Handbook topic or policy question to search.")
    top_k: int = Field(default=5, ge=1, le=8, description="Maximum number of policy chunks to retrieve.")


class PolicyLookupInput(BaseModel):
    policy_id: str = Field(..., min_length=5, max_length=40, description="Exact handbook policy ID, e.g. DFS-LV-7.1.")


class HandbookSearchTool(BaseTool):
    """Search handbook chunks authorized for the server-resolved Identity."""

    name: str = "handbook_search"
    description: str = (
        "Search authorized sections of the Deccan Financial Services Employee Handbook. "
        "Returns policy text chunks and verified source metadata."
    )
    args_schema: Type[BaseModel] = HandbookSearchInput
    _identity: Identity = PrivateAttr()
    _retriever: HandbookRetrieverProtocol = PrivateAttr()
    _db_path: Path | None = PrivateAttr(default=None)
    _audit_db_path: Path | None = PrivateAttr(default=None)

    def __init__(
        self,
        identity: Identity,
        retriever: HandbookRetrieverProtocol,
        db_path: Path | None = None,
        audit_db_path: Path | None = None,
        **kwargs,
    ) -> None:
        super().__init__(**kwargs)
        self._identity = identity
        self._retriever = retriever
        self._db_path = db_path
        self._audit_db_path = audit_db_path

    def _run(self, query: str, top_k: int = 5) -> str:
        db = connect(readonly=True, db_path=self._db_path)
        repo = HRRepository(db, audit_db_path=self._audit_db_path)
        try:
            tiers = Authorizer(db).handbook_tiers(self._identity)
            if not tiers:
                raise AuthorizationError("Handbook access denied for authenticated role")
            results = self._retriever.search(query.strip(), self._identity, top_k=top_k)
            filtered = [
                item for item in results
                if isinstance(item, dict)
                and isinstance(item.get("metadata"), dict)
                and item["metadata"].get("access_tier") in tiers
            ]
            if self._audit_db_path is not None:
                repo.audit(self._identity, "handbook_search", "allowed" if filtered else "refused", "tier-filtered search")
            return json.dumps({"results": filtered, "authorized_tiers": sorted(tiers)}, ensure_ascii=False)
        except HandbookRetrieverUnavailableError as exc:
            return json.dumps({"results": [], "error": str(exc)}, ensure_ascii=False)
        finally:
            db.close()


class PolicyLookupTool(BaseTool):
    """Look up an exact handbook policy ID after checking SQLite access_tier authorization."""

    name: str = "policy_id_lookup"
    description: str = (
        "Look up one exact handbook policy ID (such as DFS-LV-7.1) if the authenticated user's "
        "access tier permits it."
    )
    args_schema: Type[BaseModel] = PolicyLookupInput
    _identity: Identity = PrivateAttr()
    _retriever: HandbookRetrieverProtocol = PrivateAttr()
    _db_path: Path | None = PrivateAttr(default=None)
    _audit_db_path: Path | None = PrivateAttr(default=None)

    def __init__(
        self,
        identity: Identity,
        retriever: HandbookRetrieverProtocol,
        db_path: Path | None = None,
        audit_db_path: Path | None = None,
        **kwargs,
    ) -> None:
        super().__init__(**kwargs)
        self._identity = identity
        self._retriever = retriever
        self._db_path = db_path
        self._audit_db_path = audit_db_path

    def _run(self, policy_id: str) -> str:
        cleaned = policy_id.strip().upper()
        if not _POLICY_ID_RE.fullmatch(cleaned):
            raise AuthorizationError("Invalid handbook policy ID format")
        db = connect(readonly=True, db_path=self._db_path)
        repo = HRRepository(db, audit_db_path=self._audit_db_path)
        try:
            tiers = Authorizer(db).handbook_tiers(self._identity)
            if not tiers:
                raise AuthorizationError("Handbook access denied")
            row = db.execute(
                "SELECT access_tier FROM handbook_sections WHERE policy_id=?",
                (cleaned,),
            ).fetchone()
            if row is not None and str(row[0]) not in tiers:
                raise AuthorizationError(f"Access denied for restricted policy {cleaned}")
            results = self._retriever.lookup_policy(cleaned, self._identity)
            filtered = [
                item for item in results
                if isinstance(item, dict)
                and isinstance(item.get("metadata"), dict)
                and item["metadata"].get("access_tier") in tiers
            ]
            if self._audit_db_path is not None:
                repo.audit(self._identity, "policy_id_lookup", "allowed" if filtered else "refused", f"policy {cleaned}")
            return json.dumps({"results": filtered, "policy_id": cleaned}, ensure_ascii=False)
        except HandbookRetrieverUnavailableError as exc:
            return json.dumps({"results": [], "policy_id": cleaned, "error": str(exc)}, ensure_ascii=False)
        finally:
            db.close()


def build_handbook_tools(
    identity: Identity,
    retriever: HandbookRetrieverProtocol,
    *,
    db_path: Path | None = None,
    audit_db_path: Path | None = None,
) -> list[BaseTool]:
    """Construct the controlled handbook tools bound to the authenticated Identity."""
    return [
        HandbookSearchTool(identity, retriever, db_path=db_path, audit_db_path=audit_db_path),
        PolicyLookupTool(identity, retriever, db_path=db_path, audit_db_path=audit_db_path),
    ]
