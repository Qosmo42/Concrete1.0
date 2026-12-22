"""Word running heads, protected stories and Writer-specific print preparation."""

from copy import deepcopy
from pathlib import Path

from docx.oxml.ns import qn
from docx.shared import Mm, Pt

from .profile import Profile
from .wordml import load_doc, xml


def header_matches(sec, head):
    if sec.header.is_linked_to_previous:
        return False
    node = sec.header._element
    code = "".join(x.text or "" for x in node.xpath(".//w:instrText"))
    sizes = node.xpath(".//w:sz/@w:val")
    return (
        "MOD(" in code
        and f'= 1 "{head.odd}" "{head.even}"' in code
        and str(round(head.size_pt * 2)) in sizes
        and head.east_asia in node.xpath(".//w:rFonts/@w:eastAsia")
        and head.font in node.xpath(".//w:rFonts/@w:ascii")
        and bool(node.xpath(".//w:pBdr/w:bottom"))
    )


def _title_run(p, head):
    run = p.add_run()
    run.font.size = Pt(head.size_pt)
    run.font.name = head.font
    run._r.get_or_add_rPr().rFonts.set(qn("w:eastAsia"), head.east_asia)
    return run


def running_head(sec, head):
    if header_matches(sec, head):
        return
    sec.header.is_linked_to_previous = False
    node = sec.header._element
    if (
        node.xpath(".//w:drawing | .//w:tbl | .//w:pict | .//w:sdt | .//w:object | .//w:hyperlink")
        or len(node) != 1
    ):
        raise ValueError(
            "Complex header would be overwritten. Remove headers from the policy to keep it."
        )
    p = sec.header.paragraphs[0]
    p.clear()
    pr = p._p.get_or_add_pPr()
    for tag in ("pBdr", "jc", "spacing", "ind"):
        for child in pr.findall(qn("w:" + tag)):
            pr.remove(child)
    border = xml("pBdr")
    border.append(xml("bottom", val="single", sz=5, space=3, color="000000"))
    pr.insert_element_before(border, "w:shd", "w:tabs", "w:snapToGrid", "w:spacing", "w:jc")
    p.paragraph_format.line_spacing = 1.0
    p.paragraph_format.space_after = p.paragraph_format.space_before = Pt(0)
    p.alignment = 1

    def frag(kind, val):
        r = _title_run(p, head)
        if kind == "fldChar":
            x = xml(kind, fldCharType=val)
        else:
            x = xml(kind)
            x.set(qn("xml:space"), "preserve")
            x.text = val
        r._r.append(x)

    def begin(val):
        frag("fldChar", "begin")
        frag("instrText", val)

    def end(val):
        frag("fldChar", "separate")
        frag("t", val)
        frag("fldChar", "end")

    begin(" IF ")
    begin(" = MOD(")
    begin(" PAGE ")
    end("1")
    frag("instrText", ",2) ")
    end("1")
    frag("instrText", f' = 1 "{head.odd}" "{head.even}" ')
    end(head.odd)


def office_print_copy(source: Path, dest: Path, policy: Profile) -> Path:
    """Translate generated Word IF fields for Writer without changing the delivered DOCX."""
    headers = policy.headers
    if headers is None:
        return source
    doc = load_doc(source)
    doc.settings.odd_and_even_pages_header_footer = True
    for i, sec in enumerate(doc.sections, 1):
        head = headers.at(i)
        layout = policy.layout(i)
        if layout.binding == "left" and layout.gutter:
            sec.left_margin = Mm(layout.left + layout.gutter)
            sec.gutter = Mm(0)
        # Preserve active default stories on even pages, including linked footers.
        props = sec._sectPr
        for kind in (
            ["footerReference", "headerReference"] if i < head.from_section else ["footerReference"]
        ):
            refs = props.findall(qn("w:" + kind))
            for ref in refs:
                if ref.get(qn("w:type")) == "even":
                    props.remove(ref)
                elif ref.get(qn("w:type")) == "default":
                    even = deepcopy(ref)
                    even.set(qn("w:type"), "even")
                    ref.addnext(even)
        if i < head.from_section:
            continue
        if not header_matches(sec, head):
            raise ValueError("Expected a formatted running head")
        para = sec.header.paragraphs[0]
        template = deepcopy(para._p)
        for part, title in ((sec.header, head.odd), (sec.even_page_header, head.even)):
            part.is_linked_to_previous = False
            node = part._element
            for child in list(node):
                node.remove(child)
            node.append(deepcopy(template))
            p = part.paragraphs[0]
            p.clear()
            _title_run(p, head).text = title
    doc.save(str(dest))
    return dest


def prepare_headers(doc, pol: Profile):
    if pol.headers:
        if doc.settings.odd_and_even_pages_header_footer:
            for i, sec in enumerate(doc.sections, 1):
                pairs = [(sec.footer, sec.even_page_footer)]
                if i < pol.headers.from_section:
                    pairs.append((sec.header, sec.even_page_header))
                for odd, even in pairs:
                    if odd.is_linked_to_previous and even.is_linked_to_previous:
                        continue
                    if odd._element.xpath(".//w:drawing | .//w:pict | .//w:tbl") or even._element.xpath(
                        ".//w:drawing | .//w:pict | .//w:tbl"
                    ):
                        raise ValueError("Distinct illustrated odd/even stories need manual review")

                    def signature(part):
                        return tuple(
                            (e.tag, e.text)
                            for e in part._element.xpath(".//w:t | .//w:instrText")
                            if not (e.text or "").isdigit()
                        )

                    if signature(odd) != signature(even):
                        raise ValueError("Separate odd and even stories would be lost")
        doc.settings.odd_and_even_pages_header_footer = False
    elif (
        doc.settings.odd_and_even_pages_header_footer
        and pol.page_mm.binding == "left"
        and any(pol.layout(i).gutter for i in range(1, len(doc.sections) + 1))
    ):
        raise ValueError("Fixed gutter with separate headers requires an explicit headers policy")
