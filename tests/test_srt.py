from karaoke_caps.srt import Cue, parse_srt, format_srt

SAMPLE = """1
00:00:01,000 --> 00:00:03,000
Ye video duniya badal dega

2
00:00:03,500 --> 00:00:05,000
Wait for it
"""


def test_parse_basic():
    cues = parse_srt(SAMPLE)
    assert len(cues) == 2
    assert cues[0].start == 1.0
    assert cues[0].end == 3.0
    assert cues[0].text == "Ye video duniya badal dega"


def test_word_timing_fills_cue():
    cues = parse_srt(SAMPLE)
    words = cues[0].words()
    assert len(words) == 5
    assert abs(words[0].start - 1.0) < 1e-9
    assert abs(words[-1].end - 3.0) < 1e-9
    # words are contiguous and ordered
    for a, b in zip(words, words[1:]):
        assert b.start >= a.end


def test_roundtrip():
    cues = parse_srt(SAMPLE)
    assert "00:00:01,000 --> 00:00:03,000" in format_srt(cues)


def test_strips_html_tags():
    cues = parse_srt("1\n00:00:00,000 --> 00:00:01,000\n<b>bold</b> text\n")
    assert cues[0].text == "bold text"
