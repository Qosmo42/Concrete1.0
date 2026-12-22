"""PDF measurements. Coordinates use physical page numbers and millimetres."""

import base64
from collections import defaultdict
from io import BytesIO
from math import ceil
from pathlib import Path
from threading import RLock

import pypdfium2 as pdfium
from PIL import Image
from pypdfium2 import raw

from .alignment import compare, fingerprints
from .geometry import POINT, body_bounds, overflows, rectangles
from .profile import Profile

# PDFium requires serial API access within one process.
PDF_LOCK = RLock()


def compact(s: str) -> str:
    return "".join(s.split())


def lines(text, height):
    # PDFium character indices may differ from Python string indices (ligatures).
    start = 0
    count = text.count_chars()
    for end in range(count + 1):
        if end < count and raw.FPDFText_GetUnicode(text, end) not in (10, 13):
            continue
        left, start = start, end + 1
        if left == end:
            continue
        value = text.get_text_range(left, end - left)
        if not value.strip():
            continue
        while left < end and chr(raw.FPDFText_GetUnicode(text, left)).isspace():
            left += 1
        x, low, _, high = text.get_charbox(left, loose=True)
        yield ((height - (low + high) / 2) * POINT, x * POINT, value.strip())


def raster(page, scale, crop=(0, 0, 0, 0)):
    """Bound native allocations before PDFium renders, including rotated crops."""
    w, h = page.get_size()
    left, bottom, right, top = crop
    width = ceil(w * scale) - ceil(left * scale) - ceil(right * scale)
    height = ceil(h * scale) - ceil(top * scale) - ceil(bottom * scale)
    if min(width, height) <= 0 or (Image.MAX_IMAGE_PIXELS and width * height > Image.MAX_IMAGE_PIXELS):
        raise ValueError("Raster outside the supported pixel range. Reduce DPI or adjust the crop.")
    return page.render(scale=scale, crop=crop)


def preview(page, width):
    bitmap = raster(page, width / page.get_width())
    try:
        out = BytesIO()
        bitmap.to_pil().convert("RGB").save(out, "JPEG", quality=82)
        return base64.b64encode(out.getvalue()).decode("ascii")
    finally:
        bitmap.close()


def _header_evidence(page, layout, n, head):
    spec = head.verify
    assert spec is not None
    sizes = set()
    fonts = set()
    candidates = []
    text_bottom = 0
    left, top, right, _ = body_bounds(page, layout, n)
    for obj, kind, (x, y, r, b) in rectangles(page):
        if b > top:
            continue
        if kind == "text":
            text_bottom = max(text_bottom, b)
            if spec.size:
                sizes.add(round(obj.get_font_size(), 2))
            if spec.fonts:
                fonts.add(obj.get_font().get_base_name().split("+")[-1])
        elif (
            kind == "path"
            and spec.rule
            and y > 0
            and r > x
            and b - y <= spec.rule_tolerance_mm
            and abs(x - left) <= spec.rule_tolerance_mm
            and abs(r - right) <= spec.rule_tolerance_mm
        ):
            candidates.append(y)
    if spec.size and (not sizes or any(abs(v - head.size_pt) > 0.1 for v in sizes)):
        yield "header.size", head.size_pt, sorted(sizes)
    accepted = {v.casefold().replace(" ", "") for v in spec.fonts}
    if accepted and (not fonts or any(v.casefold().replace(" ", "") not in accepted for v in fonts)):
        yield "header.font", spec.fonts, sorted(fonts)
    if spec.rule and not any(y >= text_bottom for y in candidates):
        yield "header.rule", [round(left, 2), round(right, 2)], None


def _measure(path: Path, profile: Profile, images: bool, matching: bool = True) -> dict:
    rows: list[dict] = []
    issues = []
    section = 1
    head = profile.headers
    if (profile.section_mm or (head and head.section_titles)) and not profile.page_sections:
        raise ValueError(
            "Map physical section starts in page_sections before auditing section-specific rules"
        )
    unmeasured = []

    def flag(code, page, expected, actual):
        issues.append(dict(code=code, page=page, expected=expected, actual=actual))

    with PDF_LOCK, pdfium.PdfDocument(path) as document:
        size = len(document)
        for n in range(1, size + 1):
            section = profile.page_sections.get(n, section)
            layout = profile.layout(section)
            page = document[n - 1]
            try:
                width, height = page.get_size()
                text = page.get_textpage()
                try:
                    spans = sorted(lines(text, height))
                finally:
                    text.close()
                row: dict = dict(
                    page=n, width_mm=round(width * POINT, 2), height_mm=round(height * POINT, 2)
                )
                if images:
                    row["thumbnail"] = preview(page, 1200)
                if profile.check_bounds and n >= profile.body_page:
                    box = body_bounds(page, layout, n)
                    hits = overflows(page, box, profile.tolerance_mm)
                    row["bounds_mm"] = [round(a, 2) for a in box]
                    if hits:
                        row["overflows"] = hits
                        issues.extend(hit | {"page": n} for hit in hits)
                if head and head.verify and n >= head.from_page:
                    for code, expected, actual in _header_evidence(page, layout, n, head):
                        flag(code, n, expected, actual)
                rows.append(row)
            finally:
                page.close()
            for dim, actual in [("width", width), ("height", height)]:
                expected = getattr(layout, dim)
                if abs(actual * POINT - expected) > profile.tolerance_mm:
                    flag("paper." + dim, n, expected, round(actual * POINT, 2))
            body = [s for s in spans if layout.top <= s[0] <= height * POINT - layout.bottom]
            if matching:
                row["_lines"] = fingerprints(s[2] for s in body)
            if not spans:
                unmeasured.append(n)
                row["unmeasured"] = True
            row["section"] = section
            if head and n >= head.from_page:
                expected = head.section_titles.get(section, head.odd) if n % 2 else head.even
                actual = " ".join(s[2] for s in spans if s[0] < layout.top)
                if compact(actual) != compact(expected):
                    flag("header.text", n, expected, actual)
            if n < profile.body_page:
                continue
            if profile.folio:
                expected = profile.folio.replace("{n}", str(n - profile.body_page + 1))
                actual = " ".join(s[2] for s in spans if s[0] > height * POINT - layout.bottom)
                if compact(actual) != compact(expected):
                    flag("footer.text", n, expected, actual)
            if profile.anchor != "none":
                target = layout.origin(n)
                row["expected_mm"] = target
                if not body:
                    flag("anchor.missing", n, target, None)
                    continue
                x = body[0][1] if profile.anchor == "first" else min(s[1] for s in body)
                row["x_mm"] = round(x, 2)
                if abs(x - target) > profile.tolerance_mm:
                    flag("anchor.x", n, target, round(x, 2))
        if profile.bookmarks:
            bookmarks = defaultdict(list)
            for entry in document.get_toc():
                title = entry.get_title()
                dest = entry.get_dest()
                if title in profile.bookmarks and dest is not None:
                    index = dest.get_index()
                    if 0 <= index < size:
                        bookmarks[title].append(index + 1)
            for title, rule in profile.bookmarks.items():
                targets = bookmarks[title]
                if len(targets) != 1:
                    flag("bookmark.target", None, title, targets)
                elif rule.page and targets[0] != rule.page:
                    flag("bookmark.page", targets[0], dict(title=title, page=rule.page), targets[0])
                if rule.recto and len(targets) == 1 and targets[0] % 2 == 0:
                    flag("bookmark.recto", targets[0], dict(title=title, side="recto"), targets[0])
    if size < profile.body_page:
        flag("body.missing", None, profile.body_page, size)
    if profile.headers and size < profile.headers.from_page:
        flag("header.missing", None, profile.headers.from_page, size)
    return {
        "status": "issues" if issues else "incomplete" if unmeasured else "pass",
        "profile": profile.name,
        "tolerance_mm": profile.tolerance_mm,
        "file": path.name,
        "checks": ["paper"]
        + (["bounds"] if profile.check_bounds else [])
        + (["header"] if profile.headers else [])
        + (["footer"] if profile.folio else [])
        + (["anchor"] if profile.anchor != "none" else [])
        + (["bookmarks"] if profile.bookmarks else []),
        "pages": rows,
        "issues": issues,
        "unmeasured": unmeasured,
    }


def audit(path: Path, profile: Profile, *, images: bool = False, baseline: Path | None = None) -> dict:
    """Assess current pages and optionally pair corresponding body content from an earlier export."""
    result = _measure(path, profile, images, baseline is not None)
    if baseline:
        result["comparison"] = compare(result, _measure(baseline, profile, images))
        for row in result["pages"]:
            row.pop("_lines", None)
    return result


def summary(report: dict) -> dict:
    """Return review evidence without embedding page data in a tool response."""
    return {k: v for k, v in report.items() if k != "pages"} | {"page_count": len(report["pages"])}
