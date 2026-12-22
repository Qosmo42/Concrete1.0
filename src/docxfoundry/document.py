"""Inspect OOXML without a round-trip through Markdown. Modify only selected properties."""

from collections import Counter
from collections.abc import Iterator
from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path

from docx.oxml.ns import qn
from docx.shared import Mm, Pt
from docx.text.paragraph import Paragraph

from .headers import header_matches, prepare_headers, running_head
from .profile import Layout, Profile, Typography
from .tables import fit_inline_tables
from .wordml import enabled, load_doc, xml


def revision(path: Path) -> str:
    digest = sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def layout_of(doc, sec):
    attrs = {
        name: round(float(value.mm), 2)
        for name, value in [
            ("width", sec.page_width),
            ("height", sec.page_height),
            ("top", sec.top_margin),
            ("bottom", sec.bottom_margin),
            ("left", sec.left_margin),
            ("right", sec.right_margin),
            ("gutter", sec.gutter),
        ]
        if value is not None
    }
    return Layout(
        **attrs, binding="mirror" if enabled(doc.settings.element, "w:mirrorMargins") else "left"
    )


def style_of(st):
    fonts = st.element.find("./" + qn("w:rPr") + "/" + qn("w:rFonts"))
    line = st.paragraph_format.line_spacing
    return Typography(
        latin=st.font.name,
        east_asia=fonts.get(qn("w:eastAsia")) if fonts is not None else None,
        size_pt=st.font.size.pt if st.font.size is not None else None,
        line_pt=line.pt if hasattr(line, "pt") and st.paragraph_format.line_spacing_rule == 4 else None,
        bold=st.font.bold,
    )


def extract(path: Path) -> Profile:
    doc = load_doc(path)
    base = layout_of(doc, doc.sections[0])
    sections = {
        i: layout for i, sec in enumerate(doc.sections, 1) if (layout := layout_of(doc, sec)) != base
    }
    names = Counter(p.style.name for p in doc.paragraphs if p.style and p.text.strip())
    return Profile(
        name=path.stem,
        page_mm=base,
        section_mm=sections,
        styles={k: style_of(doc.styles[k]) for k in names if k in doc.styles},
        evidence={
            "page_mm": "Section settings with profile defaults for unspecified dimensions. Compare with written requirements.",
            "styles": "Direct properties of used paragraph styles. Inherited properties omitted.",
        },
    )


def objects(doc) -> dict:
    root = doc._element
    return {
        name: len(root.xpath(".//" + tag))
        for name, tag in {
            "tables": "w:tbl",
            "math": "m:oMath",
            "drawings": "w:drawing",
            "bookmarks": "w:bookmarkStart",
            "comments": "w:commentReference",
            "insertions": "w:ins",
            "deletions": "w:del",
            "hyperlinks": "w:hyperlink",
            "fields": 'w:fldChar[@w:fldCharType="begin"]',
            "controls": "w:sdt",
            "footnotes": "w:footnoteReference",
        }.items()
    }


@dataclass(slots=True)
class Block:
    index: int
    paragraph: Paragraph
    table: bool
    protected: bool

    @property
    def text(self):
        if not self.protected:
            return self.paragraph.text
        # Read the proposed wording of revisions even though python-docx skips w:ins.
        parts = self.paragraph._p.xpath(".//w:t[not(ancestor::w:del)] | .//m:t | .//w:tab | .//w:br")
        return "".join(
            "\t" if n.tag == qn("w:tab") else "\n" if n.tag == qn("w:br") else n.text or ""
            for n in parts
        )


def blocks(doc) -> Iterator[Block]:
    # Traverse OOXML once, including nested tables without duplicate merged cells.
    depth = 0
    for index, node in enumerate(doc.element.body.xpath(".//w:p[not(ancestor::w:p)]")):
        fields = node.xpath(".//w:fldChar/@w:fldCharType")
        protected = bool(
            depth
            or fields
            or node.xpath(
                "ancestor::w:sdt | ancestor::w:ins | ancestor::w:del | .//w:sdt | .//w:ins | .//w:del | .//w:fldSimple | .//w:instrText | .//w:hyperlink | .//m:oMath | .//w:commentReference"
            )
        )
        depth = max(0, depth + fields.count("begin") - fields.count("end"))
        yield Block(index, Paragraph(node, doc), bool(node.xpath("ancestor::w:tc")), protected)


def inspect(path: Path) -> dict:
    doc = load_doc(path)
    heads = []
    evidence = []
    total = 0
    for block in blocks(doc):
        total += 1
        i, p = block.index, block.paragraph
        name = p.style.name if p.style else ""
        text = block.text
        if name.startswith("Heading ") or p._p.xpath("./w:pPr/w:outlineLvl"):
            heads.append({"index": i, "style": name, "text": text[:160]})
        if any(
            k in text.lower()
            for k in (
                "装订",
                "页边距",
                "页眉",
                "行距",
                "字号",
                "margins",
                "gutter",
                "font size",
                "line spacing",
            )
        ):
            evidence.append({"index": i, "text": text[:250]})
    return dict(
        revision=revision(path),
        objects=objects(doc),
        paragraphs=total,
        sections=[layout_of(doc, s).model_dump(exclude_unset=True) for s in doc.sections],
        odd_even=doc.settings.odd_and_even_pages_header_footer,
        outline=heads,
        requirement_candidates=evidence,
        images=[str(p.partname) for p in doc.part.package.parts if p.content_type.startswith("image/")],
    )


def plan(path: Path, policy: Profile) -> dict:
    doc = load_doc(path)
    changes = []

    def change(scope, key, old, new):
        if old != new and not (
            isinstance(new, float) and isinstance(old, float) and abs(new - old) < 0.03
        ):
            changes.append(dict(target=scope, property=key, before=old, after=new))

    for i, sec in enumerate(doc.sections, 1):
        actual = layout_of(doc, sec).model_dump(exclude_unset=True)
        for key, new in policy.layout(i).model_dump().items():
            change(f"section:{i}", key, actual.get(key), new)
    if any(i > len(doc.sections) for i in policy.section_mm):
        raise ValueError("Profile refers to a section absent from the document")
    if policy.fit_tables:
        changes.extend(fit_inline_tables(doc, apply=False))
    if policy.headers:
        if policy.headers.from_section > len(doc.sections):
            raise ValueError("Running head starts beyond the final section")
        if any(
            not policy.headers.from_section <= section <= len(doc.sections)
            for section in policy.headers.section_titles
        ):
            raise ValueError("Running head titles must refer to sections within the header range")
        change("document", "odd_even", doc.settings.odd_and_even_pages_header_footer, False)
        for i, sec in enumerate(doc.sections, 1):
            head = policy.headers.at(i)
            if i >= head.from_section and not header_matches(sec, head):
                change(
                    f"section:{i}",
                    "running_head",
                    "existing",
                    head.model_dump(exclude={"verify", "section_titles"}),
                )
    for name, typo in policy.styles.items():
        if name not in doc.styles:
            raise ValueError(f"No such style: {name}")
        actual = style_of(doc.styles[name]).model_dump()
        for key, new in typo.model_dump(exclude_none=True).items():
            change("style:" + name, key, actual.get(key), new)
    return dict(
        revision=revision(path),
        profile_revision=policy.revision,
        changes=changes,
        objects=objects(doc),
        evidence=policy.evidence,
    )


def apply_layout(doc, pol: Profile):
    settings = doc.settings.element
    if enabled(settings, "w:gutterAtTop") or any(
        enabled(s._sectPr, "w:rtlGutter") for s in doc.sections
    ):
        raise ValueError("Top and RTL binding need manual review")
    prepare_headers(doc, pol)
    mirror = settings.find(qn("w:mirrorMargins"))
    if pol.page_mm.binding == "mirror":
        if mirror is None:
            mirror = xml("mirrorMargins")
            settings.insert_element_before(
                mirror, "w:bordersDoNotSurroundHeader", "w:defaultTabStop", "w:compat"
            )
        mirror.set(qn("w:val"), "1")
    elif mirror is not None:
        settings.remove(mirror)
    for i, sec in enumerate(doc.sections, 1):
        layout = pol.layout(i)
        for field, key in [
            ("page_width", "width"),
            ("page_height", "height"),
            ("left_margin", "left"),
            ("right_margin", "right"),
            ("top_margin", "top"),
            ("bottom_margin", "bottom"),
            ("gutter", "gutter"),
        ]:
            setattr(sec, field, Mm(getattr(layout, key)))
        if pol.headers and i >= pol.headers.from_section:
            if sec.different_first_page_header_footer:
                raise ValueError("Section has a distinct first page header; review before replacing")
            running_head(sec, pol.headers.at(i))
    if pol.fit_tables:
        fit_inline_tables(doc, apply=True)
    for name, style in pol.styles.items():
        st = doc.styles[name]
        if style.size_pt is not None:
            st.font.size = Pt(style.size_pt)
        if style.line_pt is not None:
            st.paragraph_format.line_spacing = Pt(style.line_pt)
        if style.bold is not None:
            st.font.bold = style.bold
        if style.latin or style.east_asia:
            fonts = st.element.get_or_add_rPr().get_or_add_rFonts()
            for name, font in [
                ("ascii", style.latin),
                ("hAnsi", style.latin),
                ("eastAsia", style.east_asia),
            ]:
                if font:
                    fonts.set(qn("w:" + name), font)
                    fonts.attrib.pop(qn("w:" + name + "Theme"), None)


def content_signature(doc):
    """Main story content and object inventory, excluding section and style properties."""
    h = sha256()
    for x in doc._element.xpath(".//w:t | .//m:t | .//w:instrText | .//w:delText"):
        h.update(x.tag.encode() + b"\x00" + (x.text or "").encode() + b"\x00")
    for node in doc._element.xpath(".//w:pStyle | .//w:rStyle | .//w:tblStyle | .//w:ilvl | .//w:numId"):
        h.update(node.tag.encode() + b"\x00" + node.get(qn("w:val"), "").encode() + b"\x00")
    return h.digest(), objects(doc)
