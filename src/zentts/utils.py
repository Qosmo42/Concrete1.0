"""Text parsing, chunking, and ffmpeg audio merging helpers for ZenTTS."""

import os
import re
import shutil
import subprocess
from pathlib import Path

END_MARKER = "END"
ABBREVIATIONS = (
    "Mr", "Mrs", "Ms", "Dr", "Prof", "Sr", "Jr", "St", "vs", "etc", "e.g", "i.e"
)


def contains_sinhala(text: str) -> bool:
    """Return True if text contains any Sinhala Unicode characters (U+0D80-U+0DFF)."""
    return any("\u0d80" <= ch <= "\u0dff" for ch in text)


def split_into_lines(text: str) -> list[str]:
    """Return non-empty lines with normalized internal whitespace."""
    lines: list[str] = []
    for raw_line in text.splitlines():
        cleaned = re.sub(r"\s+", " ", raw_line).strip()
        if cleaned:
            lines.append(cleaned)
    return lines


def split_into_sentences(text: str) -> list[str]:
    """Split text into clean sentences while respecting newlines and abbreviations."""
    if not text.strip():
        return []

    abbrev_pattern = r"\b(?:" + "|".join(re.escape(a) for a in ABBREVIATIONS) + r")\."
    sentences: list[str] = []

    for line in split_into_lines(text):
        protected = re.sub(
            abbrev_pattern,
            lambda m: m.group(0).replace(".", "<DOT>"),
            line,
            flags=re.IGNORECASE,
        )
        parts = re.split(r"(?<=[.!?])(?:[\"'”’)\]]*)\s+", protected)
        for part in parts:
            cleaned = part.replace("<DOT>", ".").strip()
            if cleaned:
                sentences.append(cleaned)

    return sentences


def group_chunks(text: str, chunk_mode: str, section_size: int = 4) -> list[str]:
    """Group input text by sentence, multi-sentence section, or full text."""
    if chunk_mode == "full":
        lines = split_into_lines(text)
        return ["\n".join(lines)] if lines else []

    sentences = split_into_sentences(text)
    if chunk_mode == "section":
        size = max(1, section_size)
        return [
            " ".join(sentences[i : i + size])
            for i in range(0, len(sentences), size)
        ]

    return sentences


def slugify(text: str, max_len: int = 32) -> str:
    """Create a short filesystem-safe label from text."""
    slug = re.sub(r"[^a-zA-Z0-9]+", "_", text.lower()).strip("_")
    if len(slug) > max_len:
        slug = slug[:max_len].rstrip("_")
    return slug or "line"


def combine_mp3_files(part_files: list[Path], output_file: Path) -> None:
    """Combine MP3 clips into one MP3 using the ffmpeg concat demuxer."""
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise RuntimeError(
            "ffmpeg is required to combine MP3 files. Install it with: brew install ffmpeg"
        )

    concat_list = output_file.parent / f".{output_file.stem}_concat.txt"
    try:
        with concat_list.open("w", encoding="utf-8") as handle:
            for part in part_files:
                escaped = str(part.resolve()).replace("'", "'\\''")
                handle.write(f"file '{escaped}'\n")

        cmd = [
            ffmpeg,
            "-y",
            "-loglevel",
            "error",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            str(concat_list),
            "-c",
            "copy",
            str(output_file),
        ]
        result = subprocess.run(cmd, capture_output=True, text=True)
        if result.returncode != 0:
            raise RuntimeError(f"ffmpeg failed: {result.stderr.strip()}")
    finally:
        if concat_list.exists():
            os.remove(concat_list)
