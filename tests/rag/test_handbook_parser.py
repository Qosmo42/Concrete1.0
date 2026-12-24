"""Offline tests for PDF extraction, page preservation, chunking, and metadata validation."""

from __future__ import annotations

import pytest

from hr_assistant.database import connect
from hr_assistant.rag import (
    REQUIRED_CHUNK_METADATA,
    HandbookParseError,
    parse_handbook,
    validate_chunk_metadata,
)


def test_parse_handbook_extracts_all_88_pages_and_203_policies() -> None:
    res = parse_handbook()
    assert res.pages_processed == 88
    assert res.pages_with_text == 88
    assert res.empty_pages == ()
    assert res.invalid_metadata_count == 0
    assert len(res.policy_ids_detected) == 203
    assert len(res.chunks) >= 203
    assert set(res.chunks_by_tier.keys()) == {"ALL", "MGR", "HR"}


def test_parse_handbook_deterministic_chunk_ids_and_page_separation() -> None:
    first = parse_handbook()
    second = parse_handbook()
    assert [c.chunk_id for c in first.chunks] == [c.chunk_id for c in second.chunks]

    # Page 1 has no printed "Page N" header; page 22 is Chapter 07 Leave Policy.
    page1_chunks = [c for c in first.chunks if c.metadata["page_number"] == 1]
    assert page1_chunks
    assert page1_chunks[0].metadata["pdf_page_index"] == 0
    assert "printed_page_number" not in page1_chunks[0].metadata

    page22_chunks = [c for c in first.chunks if c.metadata["page_number"] == 22]
    assert {c.metadata["policy_id"] for c in page22_chunks} >= {"DFS-LV-7.1", "DFS-LV-7.2"}
    for chunk in page22_chunks:
        assert chunk.metadata["chapter_number"] == "07"
        assert chunk.metadata["chapter_title"] == "Leave Policy"
        assert chunk.metadata["printed_page_number"] == 22
        assert chunk.metadata["access_tier"] == "ALL"
        assert REQUIRED_CHUNK_METADATA <= chunk.metadata.keys()


def test_parse_handbook_assigns_restricted_tiers_correctly() -> None:
    res = parse_handbook()
    by_policy = {c.metadata["policy_id"]: c.metadata for c in res.chunks}

    assert by_policy["DFS-LV-7.1"]["access_tier"] == "ALL"
    assert by_policy["DFS-MGR-27.1"]["access_tier"] == "MGR"
    assert by_policy["DFS-HRF-28.2"]["access_tier"] == "HR"


def test_validate_chunk_metadata_fails_closed_on_missing_or_weakened_tier() -> None:
    db = connect(readonly=True)
    try:
        chapters = {
            str(r[0]): (str(r[1]), str(r[2]))
            for r in db.execute("SELECT chapter_no, title, access_tier FROM handbook_chapters")
        }
        sections = {
            str(r[0]): (str(r[1]), str(r[2]), str(r[3]))
            for r in db.execute("SELECT policy_id, chapter_no, title, access_tier FROM handbook_sections")
        }
    finally:
        db.close()

    valid_meta = {
        "chunk_id": "abc123",
        "document_id": "DFS-HR-HB-2027-V7",
        "document_title": "Deccan Financial Services Employee Handbook",
        "document_version": "7.0",
        "effective_date": "2027-01-01",
        "chapter_number": "28",
        "chapter_title": "HR & Finance Operations Annex",
        "policy_id": "DFS-HRF-28.2",
        "section_title": "Indicative Salary Bands (Fixed CTC)",
        "page_number": 74,
        "pdf_page_index": 73,
        "printed_page_number": 74,
        "access_tier": "HR",
        "source_file": "handbook.pdf",
    }
    validate_chunk_metadata(valid_meta, chapters, sections)

    # Lowering HR-tier policy to ALL must fail closed.
    weakened = {**valid_meta, "access_tier": "ALL"}
    with pytest.raises(HandbookParseError):
        validate_chunk_metadata(weakened, chapters, sections)

    # Missing required field must fail closed.
    missing = {k: v for k, v in valid_meta.items() if k != "access_tier"}
    with pytest.raises(HandbookParseError):
        validate_chunk_metadata(missing, chapters, sections)

    # Wrong chapter ownership must fail closed.
    wrong_ch = {**valid_meta, "chapter_number": "07", "chapter_title": "Leave Policy"}
    with pytest.raises(HandbookParseError):
        validate_chunk_metadata(wrong_ch, chapters, sections)


def test_malformed_or_missing_pdf_raises_parse_error(tmp_path) -> None:
    missing_pdf = tmp_path / "missing.pdf"
    with pytest.raises(HandbookParseError):
        parse_handbook(missing_pdf)

    bad_pdf = tmp_path / "corrupt.pdf"
    bad_pdf.write_bytes(b"not a real pdf document")
    with pytest.raises(HandbookParseError):
        parse_handbook(bad_pdf)
