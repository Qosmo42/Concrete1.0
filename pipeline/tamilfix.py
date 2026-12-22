"""Rule-based cleanup of Tamil text extracted from Samacheer Kalvi PDFs.

Fixes the common glyph-mapping artifacts:
  * U+FFFD replacement chars        ப�ொருள்      -> பொருள்
  * visual-order prefix vowel signs   ெசயல்        -> செயல்
  * split two-part vowel signs        ப ெ ா        -> பொ
  * doubled vowel sign / pulli        த்தாாய், ப்்ப -> த்தாய், ப்ப
  * doubled consonant after pulli     ப்்பபேழை     -> ப்பேழை
"""
import re

CONS = "கஙசஞடணதநபமயரலவழளறனஜஷஸஹ"
C = f"[{CONS}]"
PREFIX = "ெேை"  # vowel signs drawn before the consonant

_ws = re.compile(r"[ \t\u00a0\u2009\u200a\u202f]+")


def fix_tamil(s: str) -> str:
    if not s:
        return s
    s = s.replace("\ufffd", "").replace("\u200b", "")
    # doubled consonant introduced next to a doubled pulli:  ப்்பபே -> ப்பே
    s = re.sub(rf"({C})்்({C})\2(?=[\u0BBE-\u0BCC])", r"\1்\2", s)
    s = re.sub(r"்+", "்", s)
    s = re.sub(rf"({C})்\1\1", r"\1்\1", s)  # க்கக -> க்க (a geminate never repeats)
    # prefix vowel sign written before its consonant (not after a consonant)
    s = re.sub(rf"(^|[^{CONS}\u0BCD])([{PREFIX}])({C})", r"\1\3\2", s)
    # two-part vowels
    s = re.sub(rf"({C})ொ", r"\1ொ", s)
    s = re.sub(rf"({C})ோ?ோ", r"\1ோ", s)
    s = re.sub(rf"({C})ௌ", r"\1ௌ", s)
    s = s.replace("ொா", "ொ").replace("ோா", "ோ")
    # doubled dependent vowel signs (ாா, ிி, ...)
    s = re.sub(r"([\u0BBE-\u0BCC])\1+", r"\1", s)
    return s


_spaced = re.compile(r"(?:(?<=\s)|^)((?:[\u0B80-\u0BFF]{1,3}\s){5,}[\u0B80-\u0BFF]{1,3})(?=\s|$|[.,;:!?])")


def join_spaced(s: str) -> str:
    """Lines justified letter-by-letter come out as 'த மி ழ ர் க ளி ன்'.
    Join runs of >=6 one-letter Tamil tokens; a token ending in a pulli or a
    'stray pulli' token is glued to its neighbour."""
    def rep(m):
        toks = m.group(1).split()
        return "".join(toks)
    return _spaced.sub(rep, s)


def clean_line(s: str) -> str:
    s = _ws.sub(" ", s).strip()
    if re.search(r"[\u0B80-\u0BFF]", s):
        s = fix_tamil(s)
        s = join_spaced(s)
        s = re.sub(r"\s+்", "்", s)
    # stray watermark
    s = re.sub(r"\bwww\.tntextbooks\.in\b", "", s).strip()
    return s


if __name__ == "__main__":
    for t in ["ப�ொருந்தியது", "கவிதைப்்பபேழை", "விருந்தோம்்பல்", "முதன்்மமையானதாகும்",
              "இல்்லலாவிட்்டடாலும்", "இைணயச் ெசயல்பாடுகள்", "தமிழ்த்தாாய்", "த மி ழ ர் ்க ளி ன் ப ண் ்ப பா ட் டு"]:
        print(t, "->", clean_line(t))
