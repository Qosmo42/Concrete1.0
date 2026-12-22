"""M1 chunker tests: paragraph-aware grouping, token cap, oversized handling,
overlap. Proves F1/F2 and the research-05 chunking default."""

from __future__ import annotations

from rag_engine.ingest.chunker import WordCountTokenCounter, chunk_text
from rag_engine.models import ChunkerConfig


def test_paragraphs_are_grouped_and_respect_cap() -> None:
    # Six paragraphs of ~10 tokens each; cap 25 -> groups of ~2 paragraphs.
    paras = [f"word{i} " + " ".join(["x"] * 9) for i in range(6)]
    text = "\n\n".join(paras)
    config = ChunkerConfig(strategy="paragraph", token_cap=25, overlap_tokens=0)
    chunks = chunk_text(text, config)
    counter = WordCountTokenCounter()
    assert chunks, "expected at least one chunk"
    for c in chunks:
        assert counter.count(c) <= 25 + 1  # allow the hard-split tolerance
    # All content preserved across chunks.
    rejoined = " ".join(chunks)
    for i in range(6):
        assert f"word{i}" in rejoined


def test_single_paragraph_over_cap_is_sentence_split() -> None:
    sentences = ". ".join(
        f"sentence {i} with extra words here" for i in range(10)
    ) + "."
    config = ChunkerConfig(strategy="paragraph", token_cap=20, overlap_tokens=0)
    chunks = chunk_text(sentences, config)
    assert len(chunks) > 1
    counter = WordCountTokenCounter()
    for c in chunks:
        assert counter.count(c) <= 20 + 1


def test_single_sentence_over_cap_hard_splits_on_words() -> None:
    long_sentence = " ".join(["tok"] * 100)  # no sentence terminator
    config = ChunkerConfig(strategy="paragraph", token_cap=30, overlap_tokens=0)
    chunks = chunk_text(long_sentence, config)
    assert len(chunks) >= 3
    counter = WordCountTokenCounter()
    assert all(counter.count(c) <= 31 for c in chunks)


def test_overlap_seeds_next_chunk() -> None:
    paras = [f"para{i} " + " ".join(["y"] * 9) for i in range(4)]
    text = "\n\n".join(paras)
    config = ChunkerConfig(strategy="paragraph", token_cap=12, overlap_tokens=3)
    chunks = chunk_text(text, config)
    assert len(chunks) > 1
    # The tail words of an earlier chunk reappear at the start of a later one.
    first_tail = chunks[0].split()[-3:]
    later = " ".join(chunks[1:])
    assert " ".join(first_tail) in later


def test_empty_input_yields_no_chunks() -> None:
    assert chunk_text("", ChunkerConfig()) == []
    assert chunk_text("\n\n  \n", ChunkerConfig()) == []


def test_chunker_config_id_is_stable_and_param_sensitive() -> None:
    a = ChunkerConfig(strategy="paragraph", token_cap=400, overlap_tokens=0)
    b = ChunkerConfig(strategy="paragraph", token_cap=400, overlap_tokens=0)
    c = ChunkerConfig(strategy="paragraph", token_cap=500, overlap_tokens=0)
    assert a.config_id == b.config_id
    assert a.config_id != c.config_id
