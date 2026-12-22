"""Build an ASS subtitle file from cues, with karaoke or pop styling."""

from __future__ import annotations

from dataclasses import dataclass, field

from .srt import Cue, Word


@dataclass
class Style:
    font: str = "Patrick Hand"
    size: int = 64                # px on the 1080p play-res canvas
    color: str = "#FFFFFF"        # base text colour
    highlight: str = "#FFE14D"    # karaoke fill / active-word colour
    outline_color: str = "#000000"
    outline: float = 4.0
    position: str = "bottom"      # bottom | middle | top
    margin_v: int = 120
    uppercase: bool = False
    max_words: int = 4
    max_chars: int = 26

    ALIGN = {"bottom": 2, "middle": 5, "top": 8}


def _ass_color(hexstr: str, alpha: int = 0) -> str:
    h = hexstr.lstrip("#")
    if len(h) != 6:
        raise ValueError(f"bad colour: {hexstr!r}")
    r, g, b = h[0:2], h[2:4], h[4:6]
    return f"&H{alpha:02X}{b}{g}{r}".upper()


def group_lines(words: list[Word], st: Style) -> list[list[Word]]:
    """Group words into caption lines, respecting word and character caps."""
    lines: list[list[Word]] = []
    cur: list[Word] = []
    chars = 0
    for w in words:
        l = len(w.text)
        if cur and (len(cur) >= st.max_words or chars + l + 1 > st.max_chars):
            lines.append(cur)
            cur, chars = [], 0
        cur.append(w)
        chars += l + (1 if chars else 0)
    if cur:
        lines.append(cur)
    return lines


def _flatten(cues: list[Cue], st: Style) -> list[Word]:
    words = []
    for c in cues:
        words.extend(c.words())
    if st.uppercase:
        for w in words:
            w.text = w.text.upper()
    return words


def _header(st: Style) -> str:
    align = st.ALIGN[st.position]
    margin = st.margin_v
    if st.position == "top":
        margin = st.margin_v
    return "\n".join([
        "[Script Info]",
        "ScriptType: v4.00+",
        "PlayResX: 1920",
        "PlayResY: 1080",
        "WrapStyle: 2",
        "ScaledBorderAndShadow: yes",
        "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, "
        "OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, "
        "ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, "
        "Alignment, MarginL, MarginR, MarginV, Encoding",
        (
            f"Style: Cap,{st.font},{st.size},{_ass_color(st.highlight)},"
            f"{_ass_color(st.color)},{_ass_color(st.outline_color)},&H00000000,"
            f"0,0,0,0,100,100,0,0,1,{st.outline},0,{align},60,60,{margin},1"
        ),
        "",
        "[Events]",
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, "
        "Effect, Text",
    ])


def _ts(t: float) -> str:
    if t < 0:
        t = 0.0
    h = int(t // 3600)
    m = int((t % 3600) // 60)
    s = t % 60
    return f"{h}:{m:02d}:{s:05.2f}"


def _escape(text: str) -> str:
    return text.replace("\\", "\\\\").replace("{", "\\{").replace("}", "\\}")


def build_ass(cues: list[Cue], st: Style | None = None, mode: str = "karaoke") -> str:
    st = st or Style()
    if mode not in ("karaoke", "pop", "static"):
        raise ValueError(f"unknown mode: {mode}")
    words = _flatten(cues, st)
    lines = group_lines(words, st)
    events: list[str] = []

    if mode == "karaoke":
        for line in lines:
            start, end = line[0].start, line[-1].end
            span = max(end - start, 0.01)
            weights = [max(len(w.text), 1) for w in line]
            total = sum(weights)
            tags = []
            for w, wt in zip(line, weights):
                cs = max(int(round(span * 100 * (wt / total))), 1)
                tags.append(f"{{\\k{cs}}}{_escape(w.text)}")
            text = " ".join(tags)
            events.append(
                f"Dialogue: 0,{_ts(start)},{_ts(end)},Cap,,0,0,0,,{text}"
            )
    elif mode == "pop":
        for line in lines:
            start, end = line[0].start, line[-1].end
            span = max(end - start, 0.01)
            weights = [max(len(w.text), 1) for w in line]
            total = sum(weights)
            cursor = start
            for w, wt in zip(line, weights):
                dur = span * (wt / total)
                ws, we = cursor, cursor + dur
                cursor = we
                text = (
                    "{\\fscx64\\fscy64"
                    f"\\t(0,90,\\fscx112\\fscy112)"
                    f"\\t(90,170,\\fscx100\\fscy100)}}{_escape(w.text)}"
                )
                events.append(
                    f"Dialogue: 0,{_ts(ws)},{_ts(we)},Cap,,0,0,0,,{text}"
                )
    else:  # static
        for line in lines:
            text = " ".join(_escape(w.text) for w in line)
            events.append(
                f"Dialogue: 0,{_ts(line[0].start)},{_ts(line[-1].end)},Cap,,0,0,0,,{text}"
            )

    return _header(st) + "\n" + "\n".join(events) + "\n"
