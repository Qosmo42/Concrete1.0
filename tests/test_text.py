from rfp_responder.text import content_tokens, lexical_support, numbers, sentences, stem


def test_stem_unifies_common_forms():
    assert stem("encryption") == stem("encrypted")
    assert stem("availability") == stem("available")
    assert stem("99.95") == "99.95"


def test_sentences_keep_decimal_numbers_intact():
    parts = sentences("SLA is 99.95% monthly. TLS 1.2 or later is used.")
    assert parts == ["SLA is 99.95% monthly.", "TLS 1.2 or later is used."]


def test_numbers_normalise_trailing_zeros():
    assert numbers("99.90% and 4 hours") == {"99.9", "4"}


def test_lexical_support_requires_matching_numbers():
    passage = "Dedicated endpoints carry a 99.95% monthly availability SLA."
    assert lexical_support("Dedicated endpoints carry a 99.95% availability SLA.", passage) == 1.0
    assert lexical_support("Dedicated endpoints carry a 99.99% availability SLA.", passage) == 0.0


def test_content_tokens_drop_stopwords():
    assert "the" not in content_tokens("The supplier must encrypt the data")
