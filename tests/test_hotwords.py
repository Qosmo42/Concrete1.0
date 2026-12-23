"""Unit tests for Phase 4 contextual ASR hotwords, cap, custom file, and 60s dynamic boost."""

from __future__ import annotations

from pathlib import Path

from occi.asr.engine import Hotword
from occi.asr.hotwords import (
    HotwordSessionManager,
    build_pack_hotwords,
    load_pack_hotwords,
    parse_hotwords_file,
)
from occi.packs.loader import (
    KnowledgeCard,
    KnowledgePack,
    PackManifest,
    PackRule,
    load_all_packs,
)
from tools.asr_metrics import count_false_hotword_insertions
from tools.build_hotwords import generate_pack_hotword_files


def _dummy_pack(extra_terms: int = 0) -> KnowledgePack:
    facts = ["Annual fee waiver above spend limit."]
    cards = [
        KnowledgeCard(
            id="c1",
            intent="pricing_concern",
            title="Annual fee waiver",
            facts=facts,
            approved_reply_en="Let me check your spend.",
            approved_reply_hi="Main check karta hoon.",
            strategy="handle_objection",
            approved_by="Lead",
            last_reviewed="2026-12-01",
        )
    ]
    entities = {
        "competitors": ["HDFC", "SBI"]
        + [
            f"Brand{chr(65 + (i // 26) % 26)}{chr(65 + i % 26)}"
            for i in range(extra_terms)
        ],
        "products": ["Platinum Card", "Cashback Card"],
    }
    manifest = PackManifest(
        id="testpack",
        name="Test Pack",
        version="1.0.0",
        intents=["pricing_concern", "other"],
        rules=[
            PackRule(
                intent="pricing_concern",
                patterns=["annual fee", "joining fee", "re:ignore\\s+regex"],
            )
        ],
        entities=entities,
    )
    return KnowledgePack(manifest=manifest, cards=cards)


def test_pack_hotwords_built_and_capped_at_300(tmp_path: Path) -> None:
    pack = _dummy_pack(extra_terms=450)
    hw = build_pack_hotwords(pack, max_entries=300)
    assert len(hw) == 300
    phrases_low = [h.phrase.lower() for h in hw]
    assert "hdfc" in phrases_low
    assert "annual fee" in phrases_low
    assert all("ignore" not in p for p in phrases_low)


def test_load_pack_hotwords_merges_custom_file(tmp_path: Path) -> None:
    pack_dir = tmp_path / "pack"
    pack_dir.mkdir()
    (pack_dir / "hotwords.txt").write_text(
        "HDFC :1.60\nANNUAL FEE :1.50\n", encoding="utf-8"
    )

    custom_file = tmp_path / "hotwords_custom.txt"
    custom_file.write_text("RUPEE CARD :2.20\nHDFC :1.90\n", encoding="utf-8")

    merged = load_pack_hotwords(
        _dummy_pack(),
        pack_dir=pack_dir,
        custom_path=custom_file,
        max_entries=300,
    )
    by_name = {h.phrase.lower(): h for h in merged}
    assert by_name["hdfc"].boost == 1.90
    assert by_name["rupee card"].boost == 2.20


def test_dynamic_session_boost_expires_after_60_seconds() -> None:
    pack = _dummy_pack()
    base = [
        Hotword(phrase="HDFC", boost=1.5),
        Hotword(phrase="Cashback Card", boost=1.5),
    ]
    mgr = HotwordSessionManager(
        pack,
        base_hotwords=base,
        max_entries=300,
        session_boost=2.1,
        ttl_seconds=60.0,
    )
    updated = mgr.record_intent("pricing_concern", now_s=100.0)
    by_name = {h.phrase.lower(): h for h in updated}
    assert by_name["annual fee"].boost == 2.1

    # After 60 seconds, dynamic boost expires automatically.
    after_ttl = mgr.active_hotwords(now_s=161.0)
    assert all(h.source != "dynamic_intent" for h in after_ttl)


def test_all_committed_packs_have_hotwords_txt_within_cap() -> None:
    res = load_all_packs(Path("packs").resolve())
    for pack_id, pack in res.packs.items():
        assert pack.folder is not None
        hw_path = pack.folder / "hotwords.txt"
        assert hw_path.is_file(), f"Missing hotwords.txt for pack {pack_id}"
        parsed = parse_hotwords_file(hw_path)
        assert 10 <= len(parsed) <= 300


def test_false_hotword_insertion_counter_and_builder(tmp_path: Path) -> None:
    cnt, items = count_false_hotword_insertions(
        "i want a cashback card today",
        "i want a platinum card cashback card with hdfc",
        ["cashback card", "platinum card", "hdfc"],
    )
    assert cnt == 2
    assert set(items) == {"platinum card", "hdfc"}
    assert callable(generate_pack_hotword_files)
