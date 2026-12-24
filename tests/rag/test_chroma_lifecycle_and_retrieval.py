"""Offline tests for ChromaDB staged lifecycle, tier-filtered retrieval, citations, and CrewAI tool integration."""

from __future__ import annotations

import hashlib
import json
import os

import chromadb
import pytest

from hr_assistant.database import HRRepository, connect
from hr_assistant.rag import (
    ChromaHandbookRetriever,
    HandbookRetrieverProtocol,
    IngestionError,
    active_collection_name,
    get_ingestion_status,
    ingest_handbook,
    read_manifest,
    rollback_collection,
)
from hr_assistant.security import AuthorizationError, Identity
from hr_assistant.tools import build_handbook_tools


class _DeterministicFakeEmbeddings:
    """Offline keyword-bucket + hash embedding provider for deterministic cosine retrieval."""

    model_name = "mock-text-embedding-3-small"
    _TOPICS = (
        ("annual", "earned", "leave", "accrue", "encashment", "dfs-lv-7.1"),
        ("manager", "approve", "direct", "report", "dfs-mgr-27"),
        ("salary", "band", "ctc", "payroll", "increment", "dfs-hrf-28"),
        ("posh", "disciplinary", "pip", "grievance"),
        ("probation", "confirmation", "notice", "separation"),
        ("holiday", "sick", "maternity", "paternity", "casual"),
        ("expense", "travel", "hotel", "reimbursement"),
        ("ai", "governance", "model", "security"),
    )

    def _embed(self, text: str) -> list[float]:
        lowered = text.lower()
        vec = [0.0] * 16
        for idx, keywords in enumerate(self._TOPICS):
            score = sum(1.0 for kw in keywords if kw in lowered)
            vec[idx] = score
        # Add small deterministic digest components to guarantee non-zero unit vectors.
        digest = hashlib.sha256(lowered.encode("utf-8")).digest()
        for idx in range(8):
            vec[8 + idx] = (digest[idx] + 1) / 256.0 * 0.05
        norm = sum(v * v for v in vec) ** 0.5
        return [v / norm for v in vec]

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        return [self._embed(t) for t in texts]

    def embed_query(self, text: str) -> list[float]:
        return self._embed(text)


@pytest.fixture()
def identities():
    db = connect(readonly=True)
    repo = HRRepository(db)
    try:
        return {
            "EMPLOYEE": repo.identity_by_username("kavya.gill"),
            "MANAGER": repo.identity_by_username("sunitha.pillai"),
            "HR_ADMIN": repo.identity_by_username("sai.joseph"),
            "PAYROLL_ADMIN": repo.identity_by_username("mohan.iyer"),
        }
    finally:
        db.close()


@pytest.fixture()
def populated_store(tmp_path):
    store_dir = tmp_path / "chroma"
    provider = _DeterministicFakeEmbeddings()
    report = ingest_handbook(
        vectorstore_path=store_dir,
        embedding_provider=provider,
        staging_collection_name="stage_v1",
        promote=True,
    )
    return store_dir, provider, report


def test_staged_ingestion_idempotency_and_rollback(populated_store) -> None:
    store_dir, provider, report = populated_store
    assert report.pages_processed == 88
    assert report.pages_with_text == 88
    assert report.total_chunks >= 203
    assert report.policy_ids_detected_count == 203
    assert report.invalid_metadata_count == 0
    assert report.activation_status == "promoted"
    assert report.active_collection == "stage_v1"
    assert active_collection_name(store_dir) == "stage_v1"

    status = get_ingestion_status(store_dir)
    assert status["vectorstore_exists"] is True
    assert status["active_collection"] == "stage_v1"
    assert status["chunk_count"] == report.total_chunks

    # Second ingestion promotes a new collection and retains a verified backup of stage_v1.
    report2 = ingest_handbook(
        vectorstore_path=store_dir,
        embedding_provider=provider,
        staging_collection_name="stage_v2",
        promote=True,
    )
    assert report2.active_collection == "stage_v2"
    assert report2.backup_collection is not None
    assert read_manifest(store_dir)["rollback_collection"] == report2.backup_collection

    # Rollback switches back cleanly to the backup of v1.
    restored = rollback_collection(vectorstore_path=store_dir)
    assert restored == report2.backup_collection
    assert active_collection_name(store_dir) == restored


def test_failed_ingestion_preserves_existing_active_collection(populated_store) -> None:
    store_dir, _, report = populated_store
    before_active = active_collection_name(store_dir)
    assert before_active == report.active_collection

    class _FailingProvider(_DeterministicFakeEmbeddings):
        def embed_documents(self, texts: list[str]) -> list[list[float]]:
            raise RuntimeError("Simulated embedding API failure")

    with pytest.raises(IngestionError):
        ingest_handbook(
            vectorstore_path=store_dir,
            embedding_provider=_FailingProvider(),
            staging_collection_name="broken_stage",
            promote=True,
        )

    assert active_collection_name(store_dir) == before_active
    client = chromadb.PersistentClient(path=str(store_dir))
    names = {c.name for c in client.list_collections()}
    assert before_active in names
    assert "broken_stage" not in names


def test_chroma_tier_filtering_inside_query_for_all_roles(populated_store, identities) -> None:
    store_dir, provider, _ = populated_store
    retriever = ChromaHandbookRetriever(embedding_provider=provider, vectorstore_path=store_dir)
    assert isinstance(retriever, HandbookRetrieverProtocol)

    # Even when searching directly for HR salary-band terms, EMPLOYEE must only ever receive ALL chunks.
    emp_results = retriever.search("Indicative Salary Bands Fixed CTC DFS-HRF-28.2", identities["EMPLOYEE"], top_k=8)
    assert all(item["metadata"]["access_tier"] == "ALL" for item in emp_results)
    assert all(not str(item["metadata"]["policy_id"]).startswith("DFS-HRF-") for item in emp_results)

    # MANAGER can see ALL + MGR, never HR.
    mgr_results = retriever.search("Manager guide leave approval and salary bands", identities["MANAGER"], top_k=8)
    assert all(item["metadata"]["access_tier"] in {"ALL", "MGR"} for item in mgr_results)
    assert all(not str(item["metadata"]["policy_id"]).startswith("DFS-HRF-") for item in mgr_results)

    # HR_ADMIN and PAYROLL_ADMIN can retrieve HR-tier policy sections.
    hr_lookup = retriever.lookup_policy("DFS-HRF-28.2", identities["HR_ADMIN"])
    pay_lookup = retriever.lookup_policy("DFS-HRF-28.2", identities["PAYROLL_ADMIN"])
    assert hr_lookup and hr_lookup[0]["metadata"]["access_tier"] == "HR"
    assert pay_lookup and pay_lookup[0]["metadata"]["access_tier"] == "HR"

    # EMPLOYEE and MANAGER are denied exact lookup of HR policy.
    assert retriever.lookup_policy("DFS-HRF-28.2", identities["EMPLOYEE"]) == []
    assert retriever.lookup_policy("DFS-HRF-28.2", identities["MANAGER"]) == []
    # EMPLOYEE is denied exact lookup of MGR policy.
    assert retriever.lookup_policy("DFS-MGR-27.1", identities["EMPLOYEE"]) == []
    assert retriever.lookup_policy("DFS-MGR-27.1", identities["MANAGER"]) != []


def test_chroma_query_receives_server_where_filter_before_returning(populated_store, identities, monkeypatch) -> None:
    store_dir, provider, _ = populated_store
    retriever = ChromaHandbookRetriever(embedding_provider=provider, vectorstore_path=store_dir)
    captured_where = []

    orig_get_collection = retriever._get_collection

    def _wrapped_get_collection():
        col = orig_get_collection()
        orig_query = col.query

        def _spy_query(*args, **kwargs):
            captured_where.append(kwargs.get("where"))
            return orig_query(*args, **kwargs)

        monkeypatch.setattr(col, "query", _spy_query)
        return col

    monkeypatch.setattr(retriever, "_get_collection", _wrapped_get_collection)
    retriever.search("annual leave policy", identities["EMPLOYEE"], top_k=3)

    assert captured_where == [{"access_tier": "ALL"}]


def test_forged_identity_tier_cannot_expand_access(populated_store) -> None:
    store_dir, provider, _ = populated_store
    retriever = ChromaHandbookRetriever(embedding_provider=provider, vectorstore_path=store_dir)

    # Even if an Identity object somehow carried access_tier='HR' with role='EMPLOYEE',
    # Authorizer.handbook_tiers resolves role='EMPLOYEE' from SQLite -> {'ALL'}.
    forged = Identity(
        user_id="USR1072",
        username="kavya.gill",
        employee_id="DFS1072",
        role="EMPLOYEE",
        access_tier="HR",
    )
    assert retriever.lookup_policy("DFS-HRF-28.2", forged) == []


def test_chapter_search_citations_and_empty_results(populated_store, identities) -> None:
    store_dir, provider, _ = populated_store
    retriever = ChromaHandbookRetriever(embedding_provider=provider, vectorstore_path=store_dir, relevance_threshold=0.0)

    chapter_hits = retriever.search_by_chapter("07", "annual earned leave", identities["EMPLOYEE"], top_k=3)
    assert chapter_hits
    for hit in chapter_hits:
        meta = hit["metadata"]
        assert meta["document_title"] == "Deccan Financial Services Employee Handbook"
        assert meta["document_version"] == "7.0"
        assert meta["chapter_number"] == "07"
        assert meta["chapter_title"] == "Leave Policy"
        assert meta["page_number"] >= 22
        assert meta["printed_page_number"] == meta["page_number"]
        assert hit["text"].strip()

    assert retriever.search("   ", identities["EMPLOYEE"]) == []
    assert retriever.lookup_policy("INVALID_ID", identities["EMPLOYEE"]) == []


def test_crewai_handbook_tools_use_chroma_retriever(populated_store, identities) -> None:
    store_dir, provider, _ = populated_store
    retriever = ChromaHandbookRetriever(embedding_provider=provider, vectorstore_path=store_dir)
    emp = identities["EMPLOYEE"]
    tools = {t.name: t for t in build_handbook_tools(emp, retriever)}

    search_out = json.loads(tools["handbook_search"]._run(query="annual earned leave", top_k=3))
    assert search_out["authorized_tiers"] == ["ALL"]
    assert len(search_out["results"]) >= 1
    assert all(r["metadata"]["access_tier"] == "ALL" for r in search_out["results"])

    lookup_out = json.loads(tools["policy_id_lookup"]._run(policy_id="DFS-LV-7.1"))
    assert len(lookup_out["results"]) >= 1
    assert lookup_out["results"][0]["metadata"]["page_number"] == 22

    with pytest.raises(AuthorizationError):
        tools["policy_id_lookup"]._run(policy_id="DFS-HRF-28.2")


@pytest.mark.skipif(
    os.getenv("RUN_LIVE_RAG_TESTS") != "1",
    reason="Opt-in live OpenAI embedding test (set RUN_LIVE_RAG_TESTS=1 with OPENAI_API_KEY).",
)
def test_live_openai_staged_rag_optional(tmp_path) -> None:
    report = ingest_handbook(vectorstore_path=tmp_path / "live_chroma", promote=True)
    assert report.activation_status == "promoted"
