"""Text normalisation shared by chunking and retrieval."""
import re
import unicodedata

_ARABIC_DIACRITICS = re.compile(r"[ؐ-ًؚ-ٰٟۖ-ۭـ]")
_WORD = re.compile(r"[\w؀-ۿ]+", re.UNICODE)

STOPWORDS = {
    # French
    "le", "la", "les", "un", "une", "des", "de", "du", "d", "l", "et", "ou", "en", "au", "aux",
    "a", "à", "est", "sont", "que", "qui", "quoi", "quel", "quelle", "quels", "quelles", "dans",
    "pour", "par", "sur", "avec", "ce", "cet", "cette", "ces", "se", "sa", "son", "ses", "il",
    "elle", "ils", "elles", "on", "je", "tu", "nous", "vous", "me", "te", "ne", "pas", "plus",
    "comment", "pourquoi", "explique", "expliquer", "moi", "svp", "stp", "peux", "peut", "faire",
    "c", "qu", "j", "s", "n", "y", "donne", "definition", "role", "quoi", "entre",
    # Arabic / Darija (common function words)
    "في", "من", "على", "إلى", "الى", "عن", "ما", "ماهو", "ماهي", "هو", "هي", "هل", "كيف", "لماذا",
    "و", "او", "أو", "شنو", "شنا", "علاش", "كيفاش", "واش", "ديال", "ديال", "بغيت", "عافاك", "فهمني",
}


def fold(text: str) -> str:
    """Lowercase, strip Latin accents and Arabic diacritics/tatweel."""
    text = _ARABIC_DIACRITICS.sub("", text.lower())
    decomposed = unicodedata.normalize("NFKD", text)
    return "".join(ch for ch in decomposed if not unicodedata.combining(ch))


def keywords(text: str, limit: int = 12) -> list[str]:
    """Distinct, folded, non-stopword tokens in order of appearance."""
    seen: list[str] = []
    for tok in _WORD.findall(fold(text)):
        if len(tok) < 2 or tok in STOPWORDS or tok.isdigit() or tok in seen:
            continue
        seen.append(tok)
        if len(seen) >= limit:
            break
    return seen
