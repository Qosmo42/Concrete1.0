import pytest

from karaoke_caps.ass import Style, build_ass, group_lines
from karaoke_caps.srt import Cue, Word


def cue(text="ek do teen chaar", start=1.0, end=5.0):
    return Cue(start, end, text)


def test_karaoke_has_k_tags():
    out = build_ass([cue()], mode="karaoke")
    assert "\\k" in out
    assert "ek" in out and "chaar" in out


def test_pop_is_one_event_per_word():
    out = build_ass([cue()], mode="pop")
    dialogues = [ln for ln in out.splitlines() if ln.startswith("Dialogue:")]
    assert len(dialogues) == 4


def test_static_groups_into_lines():
    st = Style(max_words=2)
    out = build_ass([cue()], st, mode="static")
    dialogues = [ln for ln in out.splitlines() if ln.startswith("Dialogue:")]
    assert len(dialogues) == 2


def test_style_header():
    out = build_ass([cue()], mode="static")
    assert "PlayResX: 1920" in out
    assert "Style: Cap,Patrick Hand" in out


def test_word_grouping_respects_caps():
    words = [Word(f"w{i}", float(i), float(i) + 0.5) for i in range(9)]
    st = Style(max_words=4, max_chars=10)
    lines = group_lines(words, st)
    assert all(len(l) <= 4 for l in lines)
    assert len(lines) == 3


def test_bad_mode_raises():
    with pytest.raises(ValueError):
        build_ass([cue()], mode="nope")
