"""Chapter catalog: the single list of chapters the app knows about.

Adding a new chapter = drop its PDF into data/pdfs/ + add one entry to data/catalog.json
+ run `python scripts/ingest.py --chapter <chapter_key>`. No code changes needed.
"""

from __future__ import annotations

import json
from pathlib import Path

from pydantic import BaseModel, Field

from app.config import settings


class ChapterInfo(BaseModel):
    chapter_key: str = Field(pattern=r"^[a-z0-9_]+$", description="Unique id, used as the index folder name")
    board: str = "CBSE"
    class_level: int = Field(ge=1, le=12)
    subject: str
    chapter_no: int = Field(ge=1, description="Chapter number as printed in the book (used as a hint only)")
    chapter_title: str
    pdf_file: str

    @property
    def pdf_path(self) -> Path:
        return settings.pdf_dir / self.pdf_file

    @property
    def index_path(self) -> Path:
        return settings.index_dir / self.chapter_key

    @property
    def index_ready(self) -> bool:
        """True once scripts/ingest.py has built this chapter's indexes."""
        return (self.index_path / "manifest.json").exists()

    @property
    def display_name(self) -> str:
        return f"Ch {self.chapter_no}: {self.chapter_title}"


class Catalog(BaseModel):
    chapters: list[ChapterInfo]


def load_catalog(path: Path | None = None) -> Catalog:
    path = path or settings.catalog_path
    if not path.exists():
        raise FileNotFoundError(f"Chapter catalog not found at {path}")
    catalog = Catalog.model_validate(json.loads(path.read_text(encoding="utf-8")))
    keys = [c.chapter_key for c in catalog.chapters]
    duplicates = {k for k in keys if keys.count(k) > 1}
    if duplicates:
        raise ValueError(f"Duplicate chapter_key(s) in catalog: {sorted(duplicates)}")
    return catalog


def get_chapter(chapter_key: str) -> ChapterInfo:
    for chapter in load_catalog().chapters:
        if chapter.chapter_key == chapter_key:
            return chapter
    raise KeyError(f"Unknown chapter_key {chapter_key!r}. Check data/catalog.json.")
