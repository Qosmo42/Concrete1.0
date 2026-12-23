"""Tests for D12 FTS5 Devanagari tokenization keeping combining vowel matras whole."""

from __future__ import annotations

from occi.events import Utterance
from occi.intelligence.retrieval import KnowledgeRetriever, build_fts_query
from occi.packs.loader import KnowledgeCard, KnowledgePack, PackManifest


def test_d12_fts5_keeps_devanagari_matras_and_words_whole() -> None:
    """D12: FTS5 unicode61 tokenchars preserves Devanagari vowel signs cleanly."""
    card_exact = KnowledgeCard(
        id="hi-annual",
        intent="annual_fee",
        title="सालाना शुल्क जानकारी",
        why="सालाना शुल्क के बारे में बताएं",
        facts=["इस कार्ड पर सालाना शुल्क पात्रता के अनुसार लागू होता है।"],
        approved_reply_en="Let me check your annual fee details.",
        approved_reply_hi="मैं आपके सालाना शुल्क की जानकारी चेक करता हूँ।",
        strategy="handle_objection",
        do_not_say=[],
        status="approved",
        approved_by="Lead",
        last_reviewed="2026-12-21",
    )
    card_partial = KnowledgeCard(
        id="hi-unrelated",
        intent="tenure",
        title="साल का प्लान",
        why="साल का प्लान",
        facts=["एक साल की वैधता शामिल है।"],
        approved_reply_en="One year validity.",
        approved_reply_hi="एक साल की वैधता है।",
        strategy="explain_value",
        do_not_say=[],
        status="approved",
        approved_by="Lead",
        last_reviewed="2026-12-21",
    )
    pack = KnowledgePack(
        manifest=PackManifest(
            id="hi-test",
            name="Hindi Test",
            version="1.0",
            description="Test",
            domain="sales",
            intents=["annual_fee", "tenure"],
            default_language="hindi_devanagari",
        ),
        cards=[card_partial, card_exact],
    )

    retriever = KnowledgeRetriever()
    try:
        retriever.index_packs({"hi-test": pack})
        assert build_fts_query(["सालाना", "शुल्क"]) == '"सालाना" OR "शुल्क"'

        utt = Utterance(
            id="u-hi",
            session_id="s-hi",
            speaker="other",
            start_time=0.0,
            end_time=1.0,
            text="इसका सालाना शुल्क कितना है?",
            normalized_text="इसका सालाना शुल्क कितना है?",
            language="hindi_hinglish",
            is_final=True,
        )
        results = retriever.retrieve(pack=pack, recent_utterances=[utt], top_k=2)
        assert results
        assert results[0].card.id == "hi-annual"
    finally:
        retriever.close()
