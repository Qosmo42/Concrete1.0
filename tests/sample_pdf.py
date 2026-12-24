"""Generates a small synthetic PDF laid out like an NCERT chapter, for tests.

The text is written for this project (not copied from NCERT). The layout reproduces the
things the parser must cope with, all seen in the real NCERT PDF: running headers, printed page
numbers that differ from the PDF page index, a 'Reprint' watermark, a drop cap, a heading split
over two lines, a heading overprinted in fragments, a body line that starts with a number (must
NOT become a heading), a word hyphenated across lines, a vertical 'QUESTIONS' label with a
small-font question box, dingbat bullets that extract as "n", and the unnumbered
'What you have learnt' / 'EXERCISES' sections.
"""

from __future__ import annotations

import textwrap
from pathlib import Path

import pymupdf

PAGE_W, PAGE_H = 595, 842
FIRST_PRINTED_PAGE = 79  # pdf page 1 is printed page 79 -> offset +78

_LEAF_SENTENCES = [
    "Green plants make their own food using sunlight, water and carbon dioxide.",
    "This process takes place mainly in the leaves, inside cells that contain chloroplasts.",
    "Chlorophyll in the chloroplasts absorbs light energy and converts it into chemical energy.",
    "Water molecules are split into hydrogen and oxygen, and the oxygen is released as a by-product.",
    "Carbon dioxide enters the leaf through tiny pores called stomata on the leaf surface.",
    "Guard cells swell or shrink to open or close the stomata depending on the need for gas exchange.",
    "The carbohydrates formed are stored in the plant as starch for later use.",
    "Desert plants take up carbon dioxide at night and use it during the day.",
]

# Each item: (kind, text). kinds: title, heading, para, raw (single line, no wrapping), pagebreak
CONTENT: list[tuple[str, str]] = [
    ("title", "Life Processes"),
    ("dropcap", "H|ow do we tell whether something is alive? Living things show movement, but they also"),
    ("para", "carry out many processes inside their bodies that keep them alive even when they are still."),
    ("heading", "6.1 WHAT ARE LIFE PROCESSES?"),
    ("para", "The maintenance functions of living organisms must go on even when they are not doing "
             "anything particular. Nutrition, respiration, transportation and excretion are together "
             "called life processes."),
    ("pagebreak", ""),
    ("heading", "6.2 NUTRITION"),
    ("para", "Living organisms need energy from outside, which they obtain from food. The way an "
             "organism takes in and uses food is called its mode of nutrition."),
    ("vertical", "QUESTIONS"),
    ("small", "1. Why do plants need light to make food?"),
    ("small", "2. Name two modes of nutrition."),
    ("heading", "6.2.1 Autotrophic Nutrition"),
    ("hyphen", "Autotrophs carry out photo-|synthesis to convert simple inorganic substances into food."),
    ("para", " ".join(_LEAF_SENTENCES * 3)),
    ("raw", "Figure 6.2 Cross-section of a leaf"),
    ("raw", "6.8 Litres of air pass through the leaf in an hour in this made-up example."),
    ("para", " ".join(reversed(_LEAF_SENTENCES * 2))),
    ("pagebreak", ""),
    ("raw", "6.2.2"),
    ("raw", "Heterotrophic Nutrition"),
    ("para", "Organisms that cannot make their own food depend on other organisms. Fungi break down "
             "food outside their bodies and then absorb it, e.g. bread mould. Animals take in whole "
             "food and break it down inside their bodies."),
    ("overprint", "6.3 RESPIRATION"),
    ("para", "Food taken in is broken down in cells to release energy. Glucose is first broken into "
             "pyruvate in the cytoplasm. In the presence of oxygen, pyruvate is broken down further "
             "in the mitochondria, releasing much more energy."),
    ("pagebreak", ""),
    ("heading", "What you have learnt"),
    ("raw", "n Life processes such as nutrition and respiration are needed to maintain life."),
    ("raw", "n"),
    ("raw", "Autotrophs make food by photosynthesis; heterotrophs depend on other organisms."),
    ("heading", "E X E R C I S E S"),
    ("para", "1. Why is diffusion insufficient to meet the oxygen needs of large organisms? "
             "2. What are the raw materials for photosynthesis?"),
]


class _Writer:
    def __init__(self) -> None:
        self.doc = pymupdf.open()
        self.page: pymupdf.Page | None = None
        self.y = 0.0
        self.new_page()

    def new_page(self) -> None:
        self.page = self.doc.new_page(width=PAGE_W, height=PAGE_H)
        n = self.doc.page_count
        if n > 1:  # running headers, as on every NCERT page after the first
            self.page.insert_text((60, 40), "SCIENCE", fontsize=9)
            self.page.insert_text((450, 40), "Life Processes", fontsize=9)
        self.page.insert_text((290, 815), str(FIRST_PRINTED_PAGE + n - 1), fontsize=9)
        self.page.insert_text((420, 815), "Reprint 2025-26", fontsize=8)
        self.y = 90

    def line(self, text: str, size: float = 10.5, bold: bool = False, gap_after: float = 0, x: float = 60) -> None:
        if self.y > 760:
            self.new_page()
        assert self.page is not None
        self.page.insert_text((x, self.y), text, fontsize=size, fontname="hebo" if bold else "helv")
        self.y += size * 1.45 + gap_after

    def overprinted_heading(self, text: str, size: float = 12) -> None:
        """Draw `text` as NCERT does: several overlapping copies, each split at a different point."""
        assert self.page is not None
        for cut in (7, 10, len(text)):
            left, right = text[:cut], text[cut:]
            self.page.insert_text((60, self.y), left, fontsize=size, fontname="hebo")
            if right:
                x = 60 + pymupdf.get_text_length(left, fontname="hebo", fontsize=size)
                self.page.insert_text((x, self.y), right, fontsize=size, fontname="hebo")
        self.y += size * 1.45 + 4

    def drop_cap(self, letter: str, rest: str) -> None:
        assert self.page is not None
        self.page.insert_text((60, self.y + 8), letter, fontsize=30, fontname="hebo")
        self.page.insert_text((84, self.y), rest, fontsize=10.5, fontname="helv")
        self.y += 10.5 * 1.45

    def paragraph(self, text: str) -> None:
        lines = textwrap.wrap(text, 92)
        for i, part in enumerate(lines):
            self.line(part, gap_after=10 if i == len(lines) - 1 else 0)


def build_sample_pdf(path: Path) -> Path:
    w = _Writer()
    for kind, text in CONTENT:
        if kind == "title":
            w.line(text, size=20, bold=True, gap_after=12)
        elif kind == "heading":
            w.line(text, size=12, bold=True, gap_after=4)
        elif kind == "raw":
            w.line(text, gap_after=6)
        elif kind == "hyphen":
            first, second = text.split("|")
            w.line(first)
            w.line(second, gap_after=10)
        elif kind == "overprint":
            w.overprinted_heading(text)
        elif kind == "dropcap":
            w.drop_cap(*text.split("|"))
        elif kind == "vertical":
            for letter in text:
                w.line(letter, size=16, bold=True)
        elif kind == "small":
            w.line(text, size=9)
        elif kind == "pagebreak":
            w.new_page()
        else:
            w.paragraph(text)
    path.parent.mkdir(parents=True, exist_ok=True)
    w.doc.save(path)
    w.doc.close()
    return path


if __name__ == "__main__":
    import sys

    out = Path(sys.argv[1] if len(sys.argv) > 1 else "sample_chapter.pdf")
    print(build_sample_pdf(out))
