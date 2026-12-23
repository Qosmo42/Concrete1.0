"""Unit tests for Phase 5.4 ASR post-processing: domain lexicon, safe ITN, and Hinglish order."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from occi.asr.normalizer import HinglishNormalizer
from occi.asr.postprocess import (
    AsrPostProcessor,
    EnglishDomainLexicon,
    inverse_text_normalize,
)


def _post(tmp_path: Path) -> AsrPostProcessor:
    lex = EnglishDomainLexicon.from_json_file(
        Path("config/english_corrections.json").resolve()
    )
    hi = HinglishNormalizer.from_json_file(
        Path("config/hinglish_normalizer.json").resolve()
    )
    return AsrPostProcessor(hinglish_normalizer=hi, english_lexicon=lex)


@pytest.mark.parametrize(
    ("spoken", "expected"),
    [
        ("nine ninety nine rupees", "₹999"),
        ("five ninety nine rupees annual fee", "₹599 annual fee"),
        ("do hazaar rupaye", "₹2000"),
        ("five thousand rupees", "₹5000"),
        ("one thousand two hundred rupees", "₹1200"),
        ("five hundred rs cashback", "₹500 cashback"),
        ("two lakh rupees limit", "₹200000 limit"),
        ("one crore inr", "₹10000000"),
        ("paanch sau rupaye", "₹500"),
        ("das hazaar rupaye", "₹10000"),
        ("twenty five hundred rupees", "₹2500"),
        ("rupees five hundred", "₹500"),
        ("rs two thousand", "₹2000"),
        ("five percent cashback", "5% cashback"),
        ("paanch pratishat cashback", "5% cashback"),
        ("twelve percent interest", "12% interest"),
        ("two point five percent rate", "2.5% rate"),
        ("saath percent discount", "60% discount"),
        ("two days delivery", "2 days delivery"),
        ("six months emi", "6 months emi"),
        ("do saal warranty", "2 saal warranty"),
        ("three years plan", "3 years plan"),
        ("fifteen minutes call", "15 minutes call"),
        ("ten percent fee waiver", "10% fee waiver"),
        ("order seven four two nine", "order 7429"),
        ("otp four eight two nine one five", "otp 482915"),
        ("chaar aath do nau ek shunya", "482910"),
        ("twenty five transactions", "25 transactions"),
        ("thirty days return", "30 days return"),
        ("forty five hundred points", "4500 points"),
        ("fifty percent off", "50% off"),
        ("eighty nine rupees", "₹89"),
        ("ninety nine rupees", "₹99"),
        ("sixty two percent", "62%"),
        ("eighteen months", "18 months"),
        ("teen mahine", "3 mahine"),
        ("char din mein", "4 din mein"),
        ("bees percent", "20%"),
        ("pachas hazaar rupees", "₹50000"),
        ("ek hazaar rupaye", "₹1000"),
        # False-friend safety checks (must NEVER convert non-numeric words):
        ("Main aapke saath hoon", "Main aapke saath hoon"),
        ("aapke saath baat karni hai", "aapke saath baat karni hai"),
        ("I will do it today", "I will do it today"),
        ("ek baar check kar lijiye", "ek baar check kar lijiye"),
        ("char log aaye the", "char log aaye the"),
        ("that one thing is fine", "that one thing is fine"),
        ("das minute ruko? wait", "10 minute ruko? wait"),
    ],
)
def test_inverse_text_normalize_40_plus_en_and_hinglish_cases(
    spoken: str,
    expected: str,
) -> None:
    assert inverse_text_normalize(spoken) == expected


def test_domain_lexicon_and_postprocessor_chain(tmp_path: Path) -> None:
    pp = _post(tmp_path)
    raw = "HELLO CAN WE DO VIDEO K Y C AND CONVERT FIVE THOUSAND RUPEES TO MONTHLY E M I FOR H D F C क्रेडिट कार्ड"
    out = pp.normalize(raw)
    assert "video KYC" in out
    assert "₹5000" in out
    assert "EMI" in out
    assert "HDFC" in out
    assert "credit card" in out


def test_custom_english_lexicon_override(tmp_path: Path) -> None:
    custom = tmp_path / "english_corrections_custom.json"
    custom.write_text(json.dumps({"my brand": "MyBrandPro"}), encoding="utf-8")
    lex = EnglishDomainLexicon.from_json_file(
        Path("config/english_corrections.json").resolve(),
        custom_path=custom,
    )
    assert "MyBrandPro" in lex.apply("check my brand plan")
