import pytest

from vpa.text_utils import chunk_text, detect_language, language_code, strip_markdown


def test_strip_markdown():
    text = "# Welcome\n- **Interest**: 8.5%\n- [Details](https://example.com)\n`EMI`"
    assert strip_markdown(text) == "Welcome Interest: 8.5% Details EMI"


def test_preserve_numbers_and_underscores():
    assert strip_markdown("8.5% and account_id") == "8.5% and account_id"


@pytest.mark.parametrize("text,code,language", [
    ("What is the loan tenure?", None, "English"),
    ("ब्याज दर कितनी है?", None, "Hindi"),
    ("Loan ka interest kitna hai?", None, "Hinglish"),
    ("", "hi-IN", "Hindi"),
    ("Hello", "unknown", "English"),
])
def test_detect_language(text, code, language):
    assert detect_language(text, code) == language


@pytest.mark.parametrize("label,expected", [
    ("English", "en-IN"), ("Hindi", "hi-IN"), ("Hinglish", "hi-IN"),
    ("hi-IN", "hi-IN"), ("unsupported", "en-IN"), (None, "en-IN"),
])
def test_language_code(label, expected):
    assert language_code(label) == expected


def test_chunk_text_prefers_sentence():
    assert chunk_text("Hello there. Next sentence.", 16) == ["Hello there.", "Next sentence."]


def test_chunk_text_limit():
    original = "Loan information. " * 250
    chunks = chunk_text(original)
    assert all(0 < len(part) <= 2500 for part in chunks)
    assert " ".join(chunks) == original.strip()


def test_chunk_text_long_word():
    assert chunk_text("abcdefgh", 3) == ["abc", "def", "gh"]


def test_chunk_text_empty_and_invalid_limit():
    assert chunk_text("  ") == []
    with pytest.raises(ValueError):
        chunk_text("hello", 0)
