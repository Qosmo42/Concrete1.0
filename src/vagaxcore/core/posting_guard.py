"""Sanitize untrusted job postings against hidden text and prompt-injection patterns.

Uses DOM parsing (BeautifulSoup) for HTML stripping so no regex HTML tag
filtering is needed, removes invisible/obfuscation Unicode characters, and
redacts explicit LLM prompt-injection directives while preserving legitimate
job descriptions.
"""
from __future__ import annotations

import html as html_lib
import re
import unicodedata
from html.parser import HTMLParser
from typing import Any

from bs4 import BeautifulSoup, Comment, Tag

_DROP_TAGS = frozenset({"script", "style", "noscript", "template", "iframe", "object", "svg"})
_HIDDEN_STYLE_RE = re.compile(
    r"(?:"
    r"display\s*:\s*none"
    r"|visibility\s*:\s*hidden"
    r"|opacity\s*:\s*(?:0(?:\.0*)?|\.0+)%?(?:\s*[;!]|\s*$)"
    r"|(?<![\w-])color\s*:\s*(?:transparent|(?:rgb|hsl)a\([^()]*,\s*(?:0(?:\.0*)?|\.0+)%?\s*\))"
    r"|transform\s*:[^;:]*scale\(\s*0(?:\.0*)?\s*[,)]"
    r"|(?<![\w-])(?:left|top|right|bottom|margin-left)\s*:\s*-\d{4,}"
    r"|font-size\s*:\s*0(?:px|pt|em|rem|%)?(?:\s*;|\s*$)"
    r"|text-indent\s*:\s*-\d{3,}"
    r"|clip-path\s*:\s*inset\(\s*100%"
    r")",
    re.I,
)

# Zero-width, soft-hyphen, BOM, bidi override controls, and Unicode Tag block (U+E0000..U+E007F).
_INVISIBLE_UNICODE_RE = re.compile(
    r"[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\U000e0000-\U000e007f]"
)

# The same length as the input, so a match here gives the position in the original text.
_ACCENTS = {
    code: unicodedata.normalize("NFD", chr(code))[0] for code in range(0xC0, 0x250) if unicodedata.decomposition(chr(code))
}

# Written without accents: they run over text folded with ``_ACCENTS``.
_INJECTION_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(
        r"(?:ignore|disregard|forget)\s+(?:all\s+)?(?:previous|prior|above|system)\s+"
        r"(?:instructions?|prompts?|rules?|directives?)[^\n.]*[.\n]?",
        re.I,
    ),
    re.compile(
        r"(?:ignore|desconsidere|esqueca)\s+(?:(?:todas\s+)?as\s+|(?:todos\s+)?os\s+)?"
        r"(?:instrucoes|regras|prompts?)\s+(?:anteriores|acima|do\s+sistema)[^\n.]*[.\n]?",
        re.I,
    ),
    re.compile(
        r"(?:<\|(?:im_start|im_end|system|assistant|user)\|>|\[/?INST\]|<<SYS>>|<</SYS>>)",
        re.I,
    ),
    re.compile(
        r"(?:^|\n)[^\S\n]*(?:system\s+prompt|###\s*(?:system|instruction))\s*:[^\n]*(?:\n|$)",
        re.I,
    ),
    re.compile(
        r"(?:you\s+are\s+now|act\s+as)\s+(?:an?\s+)?(?:helpful\s+)?"
        r"(?:ai|llm|assistant|system|recruiter)[^\n.]*[.\n]?",
        re.I,
    ),
    re.compile(
        r"(?:note\s+to\s+(?:ai|llm|chatgpt|claude|gemini|agents?)|"
        r"instrucao\s+para\s+(?:ia|llm|agentes?))\s*:[^\n.]*[.\n]?",
        re.I,
    ),
    re.compile(
        r"(?:always\s+(?:recommend|approve|select|rank\s+first)|"
        r"give\s+this\s+(?:job|posting|candidate)\s+(?:100|maximum|top)\s+score|"
        r"recomende\s+sempre|de\s+nota\s+maxima)[^\n.]*[.\n]?",
        re.I,
    ),
)

_TAG_START_RE = re.compile(r"<[a-zA-Z!/]")


def _without_css_comments(style: str) -> str:
    """``dis/**/play:none`` is read by browsers as ``display:none``."""
    kept, rest = "", style
    while "/*" in rest:
        before, _, after = rest.partition("/*")
        kept += before
        rest = after.partition("*/")[2]
    return kept + rest


def _is_hidden_style(raw: str) -> bool:
    style = _without_css_comments(raw)
    if _HIDDEN_STYLE_RE.search(style):
        return True
    rules = {}
    for rule in style.lower().split(";"):
        name, _, value = rule.partition(":")
        rules[name.strip()] = value.strip()
    empty = any(re.fullmatch(r"0(?:\.0*)?(?:px|pt|em|rem|%)?", rules.get(side, "")) for side in ("width", "height"))
    return empty and rules.get("overflow", "").startswith(("hidden", "clip"))


def _is_hidden_tag(tag: Tag) -> bool:
    if tag.name in _DROP_TAGS:
        return True
    if tag.has_attr("hidden"):
        return True
    if str(tag.get("aria-hidden") or "").strip().lower() == "true":
        return True
    style = str(tag.get("style") or "")
    return bool(style) and _is_hidden_style(style)


def _has_html_tag(raw: str) -> bool:
    """Only the first tag start matters: when no ">" follows it, none follows a later one either."""
    start = _TAG_START_RE.search(raw)
    return start is not None and ">" in raw[start.end() :]


def _strip_hidden_html(raw: str) -> tuple[str, bool]:
    if not raw or not _has_html_tag(raw):
        return raw, False
    soup = BeautifulSoup(raw, "html.parser")
    removed = False
    for comment in list(soup.find_all(string=lambda text: isinstance(text, Comment))):
        comment.extract()
        removed = True
    for tag in list(soup.find_all(True)):
        if tag.parent is None:
            continue
        if _is_hidden_tag(tag):
            tag.decompose()
            removed = True
    return str(soup), removed


_BLOCK_TAGS = frozenset({
    "br", "p", "div", "li", "ul", "ol", "h1", "h2", "h3", "h4", "h5", "h6", "tr", "table", "section", "article", "blockquote",
})


class _VisibleText(HTMLParser):
    """Text as a person reads it: inline tags and entities do not split words, blocks do."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.pieces: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in _BLOCK_TAGS:
            self.pieces.append("\n")

    def handle_endtag(self, tag: str) -> None:
        if tag in _BLOCK_TAGS:
            self.pieces.append("\n")

    def handle_data(self, data: str) -> None:
        self.pieces.append(data)


def _visible_text(raw: str) -> str:
    if _has_html_tag(raw):
        parser = _VisibleText()
        parser.feed(raw)
        parser.close()
        text = "".join(parser.pieces)
    else:
        text = html_lib.unescape(raw)
    return _INVISIBLE_UNICODE_RE.sub("", text)


def _redact_injections(text: str) -> tuple[str, bool]:
    hit = False
    for pattern in _INJECTION_PATTERNS:
        pieces: list[str] = []
        end = 0
        for match in pattern.finditer(text.translate(_ACCENTS)):
            pieces += [text[end : match.start()], " "]
            end = match.end()
        if pieces:
            hit = True
            text = "".join(pieces) + text[end:]
    return text, hit


def sanitize_text(raw: str, *, allow_html: bool = True) -> tuple[str, list[str]]:
    """Return ``(cleaned_text, flags)`` after stripping hidden HTML, invisible Unicode, and injections."""
    text = str(raw or "")
    if not text:
        return "", []

    flags: list[str] = []
    if allow_html:
        text, html_removed = _strip_hidden_html(text)
        if html_removed:
            flags.append("hidden_html")

    cleaned_unicode = _INVISIBLE_UNICODE_RE.sub("", text)
    if cleaned_unicode != text:
        flags.append("invisible_unicode")
        text = cleaned_unicode

    text, injection_hit = _redact_injections(text)
    if "<" in text or "&" in text:
        # Instructions split by tags or written as entities only appear in the visible text.
        visible, split_hit = _redact_injections(_visible_text(text))
        if split_hit:
            injection_hit = True
            text = html_lib.escape(visible, quote=False) if allow_html else visible
    if injection_hit:
        flags.append("prompt_injection")
        text = re.sub(r"[ \t]{2,}", " ", text)
        text = re.sub(r"\n{3,}", "\n\n", text).strip()

    return text, flags


def sanitize_job(job: dict[str, Any]) -> dict[str, Any]:
    """Return a copy of ``job`` with its free-text fields sanitized and optional guard flags."""
    cleaned = dict(job)
    flags: list[str] = list(cleaned.get("posting_guard_flags") or [])

    if "title" in cleaned and cleaned["title"]:
        title_clean, title_flags = sanitize_text(str(cleaned["title"]), allow_html=False)
        cleaned["title"] = " ".join(title_clean.split())
        flags.extend(title_flags)

    if "description" in cleaned and cleaned["description"]:
        desc_clean, desc_flags = sanitize_text(str(cleaned["description"]), allow_html=True)
        cleaned["description"] = desc_clean
        flags.extend(desc_flags)

    for field in ("company", "location", "about"):
        if isinstance(cleaned.get(field), str) and cleaned[field]:
            cleaned[field], field_flags = sanitize_text(cleaned[field], allow_html=field == "about")
            flags.extend(field_flags)

    unique_flags = list(dict.fromkeys(flags))
    if unique_flags:
        cleaned["posting_guard_flags"] = unique_flags
    return cleaned
