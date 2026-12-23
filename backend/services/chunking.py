"""Split text into overlapping passages sized for retrieval and LLM context."""
import re

TARGET_CHARS = 1000
OVERLAP_CHARS = 150

_SENTENCE_END = re.compile(r"(?<=[.!?؟:;])\s+|\n{2,}")


def clean(text: str) -> str:
    text = text.replace("­", "")              # soft hyphens
    text = re.sub(r"-\n(\w)", r"\1", text)         # words hyphenated across lines
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n[ \t]*", "\n", text)
    return re.sub(r"\n{3,}", "\n\n", text).strip()


def split_text(text: str, target: int = TARGET_CHARS, overlap: int = OVERLAP_CHARS) -> list[str]:
    text = clean(text)
    if not text:
        return []
    if len(text) <= target:
        return [text]

    sentences = [s.strip() for s in _SENTENCE_END.split(text) if s and s.strip()]
    chunks: list[str] = []
    current = ""
    for sentence in sentences:
        # Hard-split pathological sentences (tables, lists without punctuation).
        while len(sentence) > target:
            chunks.append(sentence[:target])
            sentence = sentence[target - overlap:]
        if current and len(current) + len(sentence) + 1 > target:
            chunks.append(current)
            current = current[-overlap:].split(" ", 1)[-1] + " " + sentence
        else:
            current = f"{current} {sentence}".strip()
    if current:
        chunks.append(current)
    return chunks
