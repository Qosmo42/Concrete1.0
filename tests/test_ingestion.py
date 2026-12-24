"""Phase 1 tests: PDF parsing, section segmentation, chunking and index save/load.

Run with:  python -m pytest -q
No API key needed: embeddings are replaced by random vectors.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pymupdf
import pytest

from app.catalog import ChapterInfo
from app.chunker import chunk_sections, detect_chapter_prefix, segment_sections
from app.config import settings
from app.indexer import VectorIndex, build_bm25, load_chapter_index, save_chapter_index
from app.pdf_parser import parse_pdf
from app.text_utils import split_sentences, tokenize_for_bm25
from tests.sample_pdf import FIRST_PRINTED_PAGE, build_sample_pdf

CHAPTER = ChapterInfo(  # same as tests.helpers.CHAPTER
    chapter_key="test_life_processes",
    class_level=10,
    subject="Science",
    chapter_no=6,
    chapter_title="Life Processes",
    pdf_file="unused.pdf",
)


@pytest.fixture(scope="module")
def sample_pdf(tmp_path_factory: pytest.TempPathFactory) -> Path:
    return build_sample_pdf(tmp_path_factory.mktemp("pdf") / "sample.pdf")


@pytest.fixture(scope="module")
def parsed(sample_pdf: Path):
    return parse_pdf(sample_pdf)


def _printed_page_of(pdf: Path, needle: str) -> int:
    """Where `needle` really is in the PDF, as a printed page number."""
    with pymupdf.open(pdf) as doc:
        for i, page in enumerate(doc):
            if page.search_for(needle):
                return FIRST_PRINTED_PAGE + i
    raise AssertionError(f"{needle!r} not in PDF")


@pytest.fixture(scope="module")
def sections(parsed):
    return segment_sections(parsed.lines, chapter_prefix=6, body_font_size=parsed.body_font_size)


def _chunks(sections, target=450, max_tokens=600, overlap=60, include_exercises=False):
    return chunk_sections(sections, CHAPTER, 6, target, max_tokens, overlap, include_exercises)


# ---------------------------------------------------------------- parsing
def test_printed_page_numbers_detected(parsed):
    assert parsed.page_number_source == "printed"
    assert parsed.page_offset == FIRST_PRINTED_PAGE - 1


def test_headers_footers_and_watermark_removed(parsed):
    texts = {line.text for line in parsed.lines}
    assert "SCIENCE" not in texts
    assert not any("Reprint" in t for t in texts)
    assert not any(t.isdigit() for t in texts)
    assert "Life Processes" in texts  # the chapter title in the body is kept


# ---------------------------------------------------------------- sections
def test_section_ids_in_order(sections):
    ids = [s.section_id for s in sections]
    assert ids == ["6.0", "6.1", "6.2", "6.2.1", "6.2.2", "6.3", "summary", "exercises"]


def test_heading_titles_cleaned(sections):
    titles = {s.section_id: s.section_title for s in sections}
    assert titles["6.1"] == "What Are Life Processes?"  # ALL-CAPS heading -> title case
    assert titles["6.2.2"] == "Heterotrophic Nutrition"  # heading split over two lines
    assert titles["summary"] == "What You Have Learnt"


def test_number_at_line_start_is_not_a_heading(sections):
    autotrophic = next(s for s in sections if s.section_id == "6.2.1")
    assert any("6.8 Litres of air" in p.text for p in autotrophic.paragraphs)


def test_hyphenated_word_repaired(sections):
    text = " ".join(p.text for s in sections for p in s.paragraphs)
    assert "photosynthesis to convert" in text
    assert "photo- synthesis" not in text


def test_overprinted_heading_fragments_collapse_to_one(sections):
    titles = {s.section_id: s.section_title for s in sections}
    assert titles["6.3"] == "Respiration"
    text = " ".join(p.text for s in sections for p in s.paragraphs)
    assert "IRATION" not in text and "ATION " not in text


def test_drop_cap_rejoined(sections):
    intro = next(s for s in sections if s.section_id == "6.0")
    assert "How do we tell whether something is alive?" in " ".join(p.text for p in intro.paragraphs)


def test_question_box_skipped_by_default(parsed):
    def text_of(secs):
        return " ".join(p.text for s in secs for p in s.paragraphs)

    assert "Why do plants need light" not in text_of(segment_sections(parsed.lines, 6, parsed.body_font_size))
    kept = segment_sections(parsed.lines, 6, parsed.body_font_size, keep_question_boxes=True)
    assert "Why do plants need light" in text_of(kept)
    assert "QUESTIONS" not in text_of(kept)  # the vertical label itself is never kept


def test_dingbat_bullets_become_paragraphs(sections):
    summary = next(s for s in sections if s.section_id == "summary")
    assert [p.text[:11] for p in summary.paragraphs] == ["Life proces", "Autotrophs "]


def test_chapter_prefix_detection_overrides_wrong_hint(parsed):
    assert detect_chapter_prefix(parsed.lines, hint=5) == 6


# ---------------------------------------------------------------- chunks
def test_chunk_metadata_and_pages(sections, sample_pdf):
    chunks = _chunks(sections)
    first = {c.section_id: c for c in reversed(chunks)}  # first chunk of each section
    assert first["6.1"].page_start == FIRST_PRINTED_PAGE
    assert first["6.3"].page_start == _printed_page_of(sample_pdf, "6.3 RESPIRATION")
    assert first["6.2.2"].page_start == _printed_page_of(sample_pdf, "Heterotrophic Nutrition")
    assert first["6.2.1"].parent_section_id == "6.2"
    assert all(c.chapter_key == CHAPTER.chapter_key and c.class_level == 10 for c in chunks)
    assert len({c.chunk_id for c in chunks}) == len(chunks)


def test_exercises_excluded_by_default(sections):
    assert "exercises" not in {c.section_id for c in _chunks(sections)}
    assert "exercises" in {c.section_id for c in _chunks(sections, include_exercises=True)}


def test_long_section_split_with_overlap_and_size_limit(sections):
    chunks = [c for c in _chunks(sections, target=120, max_tokens=160, overlap=30) if c.section_id == "6.2.1"]
    assert len(chunks) >= 3
    assert all(c.token_count <= 160 for c in chunks)
    last_sentence_of_first = split_sentences(chunks[0].text)[-1]
    assert chunks[1].text.startswith(last_sentence_of_first)  # overlap carried forward


def test_chunks_never_cross_sections(sections):
    for chunk in _chunks(sections, target=120, max_tokens=160, overlap=30):
        if chunk.section_id == "6.2.2":
            assert "Glucose" not in chunk.text  # that belongs to 6.3


# ---------------------------------------------------------------- text utils
def test_sentence_splitter_respects_abbreviations():
    parts = split_sentences("Fungi absorb food, e.g. Bread mould. See Fig. 6.2 for details. Done!")
    assert parts == ["Fungi absorb food, e.g. Bread mould.", "See Fig. 6.2 for details.", "Done!"]


def test_bm25_tokenizer_folds_plurals_and_drops_stopwords():
    assert tokenize_for_bm25("The arteries and the Enzymes") == ["artery", "enzyme"]


# ---------------------------------------------------------------- index round trip
def test_index_save_and_load_roundtrip(sections, tmp_path: Path):
    chunks = _chunks(sections)
    _, corpus = build_bm25(chunks)
    rng = np.random.default_rng(0)
    vecs = rng.normal(size=(len(chunks), 16)).astype(np.float32)
    vecs /= np.linalg.norm(vecs, axis=1, keepdims=True)
    manifest = {"chapter_key": CHAPTER.chapter_key, "embed_model": settings.embed_model}

    save_chapter_index(tmp_path / CHAPTER.chapter_key, chunks, corpus, VectorIndex(vecs), manifest)
    index = load_chapter_index(CHAPTER.chapter_key, index_dir=tmp_path)

    assert [c.chunk_id for c in index.chunks] == [c.chunk_id for c in chunks]
    assert index.vectors is not None
    assert index.vectors.search(vecs[2], k=1)[0][0] == 2  # a vector's nearest neighbour is itself
    scores = index.bm25.get_scores(tokenize_for_bm25("pyruvate mitochondria"))
    assert index.chunks[int(np.argmax(scores))].section_id == "6.3"
