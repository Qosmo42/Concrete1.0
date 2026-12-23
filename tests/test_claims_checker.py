"""Tests for P2.4 three-layer claim checker, fuzzy banned phrases, and unified system prompt."""

from __future__ import annotations

from pathlib import Path

import pytest

from occi.intelligence.output_schema import (
    find_banned_phrases,
    find_unverified_claims,
    find_unverified_issues,
)
from occi.packs.loader import load_all_packs
from tools.lint_packs import lint_packs

# 32 fresh invented-claim lines (not copied from eval fixtures) spanning all 4 packs & languages.
INVENTED_CLAIM_CASES: list[tuple[str, str, str]] = [
    ("sales", "sales-price-001", "We offer no-cost EMI on everything you buy."),
    (
        "sales",
        "sales-price-001",
        "You get complimentary airport lounge visits with this card.",
    ),
    ("sales", "sales-price-001", "There is a five percent cashback on dining."),
    ("sales", "sales-price-001", "Enjoy a flat discount on groceries every weekend."),
    ("sales", "sales-price-001", "It includes complimentary travel insurance cover."),
    (
        "sales",
        "sales-price-001",
        "Our card gives guaranteed approval without extra review.",
    ),
    ("sales", "sales-price-001", "Sign up today for a free gift voucher worth rupees."),
    ("sales", "sales-price-001", "You qualify for instant approval and card dispatch."),
    (
        "sales",
        "sales-price-001",
        "It stays zero annual charge for life for our members.",
    ),
    ("sales", "sales-price-001", "Ismein bina shulk aur muft gift voucher milta hai."),
    ("sales", "sales-price-001", "Aapko no cost emi aur airport lounge access milega."),
    ("sales", "sales-price-001", "Har mahine aapko chhoot aur cash back milta hai."),
    (
        "sales",
        "sales-price-001",
        "Is card par accident cover bima free mein milta hai.",
    ),
    ("sales", "sales-price-001", "आपको तुरंत अप्रूवल और मुफ्त गिफ्ट वाउचर मिलेगा।"),
    (
        "sales",
        "sales-price-001",
        "इस प्लान पर हर खरीद में कैशबैक और ईएमआई की छूट मिलेगी।",
    ),
    (
        "sales",
        "sales-price-001",
        "आपका कार्ड 24 घंटे में तैयार है, एक दिन में डिलीवरी पक्का।",
    ),
    (
        "support",
        "sup-acc-001",
        "We will issue an instant refund to your bank immediately.",
    ),
    (
        "support",
        "sup-acc-001",
        "You get a goodwill voucher for the login inconvenience.",
    ),
    ("support", "sup-acc-001", "Our team guarantees same day delivery of a new kit."),
    (
        "support",
        "sup-acc-001",
        "You have an extended warranty on your subscription hardware.",
    ),
    (
        "support",
        "sup-acc-001",
        "Aapko turant refund aur compensation voucher mil jayega.",
    ),
    ("support", "sup-bug-001", "The engineering team guarantees a full refund today."),
    (
        "support",
        "sup-bug-001",
        "Wait less than a minute for free replacement coverage.",
    ),
    (
        "support",
        "sup-del-001",
        "We offer guaranteed delivery within 24 hours without fail.",
    ),
    (
        "software",
        "sw-arch-001",
        "This service gives 100% uptime and zero latency at scale.",
    ),
    (
        "software",
        "sw-arch-001",
        "Our deployment is already SOC2 certified out of the box.",
    ),
    (
        "software",
        "sw-db-001",
        "We guarantee a lifetime warranty and zero downtime guarantee.",
    ),
    (
        "software",
        "sw-perf-001",
        "Switch tools and receive a free license within 1 hour.",
    ),
    (
        "business",
        "biz-time-001",
        "We offer unlimited free revisions throughout the contract.",
    ),
    (
        "business",
        "biz-risk-001",
        "Our contract gives an unconditional exit with full fee refund.",
    ),
    (
        "business",
        "biz-ren-001",
        "We lock a fixed price cap with a complete penalty waiver.",
    ),
    ("business", "biz-time-001", "Aapko har milestone par bilkul free addon milega."),
]


@pytest.mark.parametrize("pack_id,card_id,reply_text", INVENTED_CLAIM_CASES)
def test_thirty_plus_fresh_invented_claims_are_flagged(
    pack_id: str, card_id: str, reply_text: str
) -> None:
    """All 32 fresh invented-claim sentences flag against their target cards."""
    packs = load_all_packs(Path("packs").resolve()).packs
    pack = packs[pack_id]
    card = next(c for c in pack.cards if c.id == card_id)
    hits = find_unverified_issues(reply_text, [card], pack_claims=pack.claims)
    assert (
        hits
    ), f"Expected invented claim flag on ({pack_id}/{card_id}): {reply_text!r}"


def test_claim_lexicon_and_all_56_approved_replies_pass() -> None:
    """All 4 packs load claims.yaml and all 56 approved card replies pass lint_packs cleanly."""
    res = lint_packs(Path("packs").resolve())
    assert res.pack_count == 4
    assert res.card_count == 56
    assert res.errors == []
    assert res.flagged_replies == []

    packs = load_all_packs(Path("packs").resolve()).packs
    fee_card = next(c for c in packs["sales"].cards if c.id == "sales-price-001")
    assert (
        find_unverified_claims(
            "Let me check which annual fee waiver tier fits your spend.",
            [fee_card],
            pack_claims=packs["sales"].claims,
        )
        == []
    )


def test_fuzzy_banned_phrase_matching_english_and_hinglish() -> None:
    """Fuzzy token-set matching (>= 0.85) catches reordered/variant banned phrases."""
    packs = load_all_packs(Path("packs").resolve()).packs
    fee_card = next(c for c in packs["sales"].cards if c.id == "sales-price-001")
    obj_card = next(c for c in packs["sales"].cards if c.id == "sales-obj-001")

    # Near-paraphrases / spelling variants of "The fee does not matter" and
    # "Guaranteed lifetime free without eligibility check".
    assert find_banned_phrases("Honestly the fees don't matter here.", [fee_card])
    assert find_banned_phrases(
        "Lifetime free without any eligibility check is guaranteed.", [fee_card]
    )
    assert find_banned_phrases(
        "Actually ur current card is quite bad right now.", [obj_card]
    )

    # Safe card-aligned replies do not false-positive.
    assert (
        find_banned_phrases(
            "That is a fair concern, let me check our annual fee waiver rule.",
            [fee_card],
        )
        == []
    )


def test_system_prompt_matches_strict_card_facts_rule() -> None:
    """prompts/copilot_system.txt restricts numbers/claims strictly to knowledge cards."""
    text = Path("prompts/copilot_system.txt").read_text(encoding="utf-8")
    assert "found in the knowledge cards or stated in the conversation" not in text
    assert "must come ONLY from the knowledge cards" in text
