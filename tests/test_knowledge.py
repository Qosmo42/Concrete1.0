def test_chunks_have_ids_and_authority(index):
    ids = {c.id for c in index.chunks}
    assert "sla-support#1" in ids
    assert index.get("sla-support#1").authority == 2
    assert index.get("2024-insurer-llm-platform#1").authority == 1
    assert index.get("2024-insurer-llm-platform#1").source_type == "past_response"


def test_search_ranks_relevant_chunk_first(index):
    hits = index.search("customer managed encryption keys HSM", k=3)
    assert hits[0].chunk_id == "security-overview#2"


def test_search_respects_exclusions(index):
    hits = index.search(
        "monthly availability SLA dedicated endpoints", k=5, exclude={"sla-support#1"}
    )
    assert "sla-support#1" not in [h.chunk_id for h in hits]


def test_search_with_only_stopwords_returns_nothing(index):
    assert index.search("the and of") == []
