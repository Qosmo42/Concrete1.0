"""Tests for D2 cross-sentence / cross-speaker secret redaction and UPI handles."""

from __future__ import annotations

from pathlib import Path

import pytest

from occi.conversation.context import ContextEngine
from occi.conversation.redact import redact_sensitive_text, redact_with_history
from occi.conversation.transcript import TranscriptManager
from occi.events import Utterance
from occi.storage.db import OcciDatabase

_SPLIT_CASES: list[tuple[list[str], str, str]] = [
    # Cards split across two utterances (digits, hyphens, spoken, Luhn & Luhn-invalid near keyword)
    (["My card number is 4532 0151"], "1283 0367", "[REDACTED_CARD]"),
    (["Card number: 4532-0150"], "4923-1118", "[REDACTED_CARD]"),
    (["Credit card 4111 1111"], "1111 1111", "[REDACTED_CARD]"),
    (["Debit card number 6011 0009"], "9013 9424", "[REDACTED_CARD]"),
    (["What is your card number?"], "4532 0151 1283 0367", "[REDACTED_CARD]"),
    (["Kaard number hai 5432 1098"], "7654 3210", "[REDACTED_CARD]"),
    (["मेरा कार्ड नंबर 4532 0151"], "1283 0367 है", "[REDACTED_CARD]"),
    (
        ["card number is four five three two zero one five one"],
        "one two eight three zero three six seven",
        "[REDACTED_CARD]",
    ),
    (
        ["Please note card four one one one one one one one"],
        "one one one one one one one one",
        "[REDACTED_CARD]",
    ),
    (["Amex card 3782 8224"], "6310 005", "[REDACTED_CARD]"),
    (["Debit card"], "4532 0151 1283 0367 please block it", "[REDACTED_CARD]"),
    (["Card number ends soon: 3530 1113"], "3330 0000", "[REDACTED_CARD]"),
    # OTP / PIN / CVV / code split across turns & speakers
    (["My OTP is"], "482915", "[REDACTED_OTP]"),
    (["Please share your OTP"], "593021", "[REDACTED_OTP]"),
    (["ओटीपी बताइए"], "482915", "[REDACTED_OTP]"),
    (["OTP hai 48"], "29 15", "[REDACTED_OTP]"),
    (["Verification code:"], "4829", "[REDACTED_OTP]"),
    (["What is the code?"], "9182", "[REDACTED_OTP]"),
    (["My CVV is"], "741", "[REDACTED_OTP]"),
    (["CVC number please"], "888", "[REDACTED_OTP]"),
    (["What is your UPI PIN?"], "1234", "[REDACTED_OTP]"),
    (["TPIN is"], "98 76", "[REDACTED_OTP]"),
    (["MPIN है"], "6543", "[REDACTED_OTP]"),
    (["My OTP is four eight two"], "nine one five", "[REDACTED_OTP]"),
    (["CVV hai"], "सात चार एक", "[REDACTED_OTP]"),
    (["PIN is one two"], "three four", "[REDACTED_OTP]"),
    (["What is your verification code?"], "554433", "[REDACTED_OTP]"),
    (["मेरा ओटीपी"], "567890 है", "[REDACTED_OTP]"),
    # Aadhaar split across turns (keyword & standalone Verhoeff)
    (["My aadhaar number is 2345 6789"], "0123", "[REDACTED_ID]"),
    (["Aadhar hai 9988"], "7766 5544", "[REDACTED_ID]"),
    (["Share your Aadhaar number"], "3456 7890 1234", "[REDACTED_ID]"),
    (["आधार नंबर 4455 6677"], "8899", "[REDACTED_ID]"),
    (
        ["aadhaar two three four five six seven eight nine"],
        "zero one two three",
        "[REDACTED_ID]",
    ),
    (["UID number 4455 6677"], "8899", "[REDACTED_ID]"),
    # Bank account numbers split across turns
    (["My account number is 123456"], "789012", "[REDACTED_ACCOUNT]"),
    (["Bank khata number"], "987654321098", "[REDACTED_ACCOUNT]"),
    (["A/C 112233"], "445566", "[REDACTED_ACCOUNT]"),
    (["खाता संख्या 44556677"], "889900", "[REDACTED_ACCOUNT]"),
    (
        ["account number four five six seven eight nine"],
        "zero one two three four",
        "[REDACTED_ACCOUNT]",
    ),
    (["Please note a/c"], "123456789", "[REDACTED_ACCOUNT]"),
    # Passwords & phone numbers split across turns
    (["My password is"], "SuperSecret123", "[REDACTED]"),
    (["Mera password hai"], "AlphaBeta99", "[REDACTED]"),
    (["मेरा पासवर्ड"], "SecretWord", "[REDACTED]"),
    (["Call me at 98765"], "43210", "[REDACTED_PHONE]"),
    (
        ["My mobile is nine eight seven six five"],
        "four three two one zero",
        "[REDACTED_PHONE]",
    ),
    (["Phone 87654"], "32109 par call karein", "[REDACTED_PHONE]"),
    # Multi-turn gap (up to 3 turns) & cross-speaker prompts
    (
        ["Can I have your card number?", "Sure one moment"],
        "4532 0151 1283 0367",
        "[REDACTED_CARD]",
    ),
    (["Send your OTP please", "Checking SMS"], "482915", "[REDACTED_OTP]"),
    (["Account number please", "Looking it up"], "123456789012", "[REDACTED_ACCOUNT]"),
    (["My credit card 4532", "Yes go ahead"], "0151 1283 0367", "[REDACTED_CARD]"),
]


@pytest.mark.parametrize(("history", "current", "expected_tag"), _SPLIT_CASES)
def test_d2_50_split_cases_redacted(
    history: list[str], current: str, expected_tag: str
) -> None:
    """All 50 cross-sentence/cross-speaker secret cases leave zero unredacted halves."""
    assert len(_SPLIT_CASES) >= 50
    updates, redacted_curr = redact_with_history(history, current)
    combined = " ".join(
        [updates.get(i, h) for i, h in enumerate(history)] + [redacted_curr]
    )
    assert (
        expected_tag in combined
    ), f"Expected {expected_tag} across turns for {history!r} + {current!r}, got {combined!r}"


def test_d2_benign_two_turn_prices_and_pincodes_stay_intact() -> None:
    """Benign adjacent prices/postal codes are not corrupted by cross-turn redaction."""
    updates, curr = redact_with_history(
        ["The plan price is 4999 rupees."],
        "Delivery pin code is 400001 for Mumbai.",
    )
    assert updates == {}
    assert "400001" in curr
    assert "[REDACTED" not in curr


def test_upi_okhdfc_and_psp_handles_redacted() -> None:
    """Single-sentence UPI handles like ravi@okhdfc are always redacted without keyword."""
    assert (
        redact_sensitive_text("Pay via ravi@okhdfc today")
        == "Pay via [REDACTED_UPI] today"
    )
    assert (
        redact_sensitive_text("Send to anita@ikwik now") == "Send to [REDACTED_UPI] now"
    )


def test_d2_pipeline_rewrites_transcript_context_and_db(tmp_path: Path) -> None:
    """Split card/OTP across You & Other rewrites TranscriptManager, ContextEngine, and DB."""
    db = OcciDatabase(tmp_path / "occi.db")
    ctx = ContextEngine()
    mgr = TranscriptManager(
        on_final_utterance=lambda u: (ctx.process_utterance(u), db.add_utterance(u)),
        on_utterance_updated=lambda u: (
            ctx.replace_utterance_text(u),
            db.update_utterance_text(u),
        ),
    )
    try:
        db.create_session(
            "s-d2", started_at=100.0, pack_id="sales", session_language="english"
        )
        u1 = Utterance(
            id="u1",
            session_id="s-d2",
            speaker="other",
            start_time=1.0,
            end_time=2.0,
            text="My credit card is 4532 0151",
            normalized_text="My credit card is 4532 0151",
            language="english",
            is_final=True,
        )
        u2 = Utterance(
            id="u2",
            session_id="s-d2",
            speaker="other",
            start_time=2.2,
            end_time=3.2,
            text="1283 0367 please charge it",
            normalized_text="1283 0367 please charge it",
            language="english",
            is_final=True,
        )
        mgr.add_utterance(u1)
        mgr.add_utterance(u2)

        _, finals, _ = mgr.snapshot()
        assert len(finals) == 2
        assert "4532" not in finals[0].normalized_text
        assert "1283" not in finals[1].normalized_text
        assert "[REDACTED_CARD]" in finals[0].normalized_text
        assert "[REDACTED_CARD]" in finals[1].normalized_text

        # Encrypted SQLite rows must also have been updated retroactively!
        loaded = db.load_session_utterances("s-d2")
        assert all(
            "4532" not in u.normalized_text and "1283" not in u.normalized_text
            for u in loaded
        )
        assert "[REDACTED_CARD]" in ctx.state.summary
    finally:
        db.close()
