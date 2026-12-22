import pytest
from conftest import BANK_RFP, RFI

from rfp_responder.models import Priority
from rfp_responder.parsing import ParseError, parse_rfp, parse_text


def test_bank_rfp_sections_and_requirements():
    doc = parse_rfp(BANK_RFP)
    assert doc.title.startswith("Harbourline Bank plc")
    assert len(doc.requirements) == 23
    assert [s.id for s in doc.answerable_sections] == ["S2", "S3", "S4", "S5", "S6"]
    first = doc.requirements[0]
    assert first.id == "HB-DEP-01"
    assert first.priority == Priority.MUST
    assert first.text.startswith("The supplier must provide dedicated")
    assert "**" not in first.text and "(MUST)" not in first.text


def test_intro_prose_with_must_is_not_a_requirement():
    doc = parse_rfp(BANK_RFP)
    assert doc.sections[0].title == "Introduction and instructions"
    assert doc.sections[0].requirements == []


def test_rfi_numbered_items_and_keyword_priorities():
    doc = parse_rfp(RFI)
    by_id = {r.id: r for r in doc.requirements}
    assert len(by_id) == 13
    assert by_id["RS-DP-01"].priority == Priority.SHOULD
    assert by_id["RS-SOV-01"].priority == Priority.MUST


def test_requirements_without_ids_get_generated_ids():
    doc = parse_text(
        "# Tender\n\n## 1. Security\n\n- Data must be encrypted.\n- Logs should be kept.\n"
        "- Nice weather today.\n"
    )
    reqs = doc.requirements
    assert [r.id for r in reqs] == ["S1-R1", "S1-R2"]
    assert [r.priority for r in reqs] == [Priority.MUST, Priority.SHOULD]


def test_duplicate_ids_are_rejected():
    with pytest.raises(ParseError):
        parse_text("# T\n\n## A\n\n- XY-1 must a\n- XY-1 must b\n")


def test_missing_title_is_rejected():
    with pytest.raises(ParseError):
        parse_text("## Section only\n\n- must do it\n")


def test_unsupported_format(tmp_path):
    f = tmp_path / "rfp.xlsx"
    f.write_text("x")
    with pytest.raises(ParseError):
        parse_rfp(f)


def test_docx_rfp(tmp_path):
    import docx

    d = docx.Document()
    d.add_heading("City Council AI Tender", level=0)
    d.add_heading("Security", level=1)
    d.add_paragraph("CC-SEC-1 (MUST) Data must be encrypted at rest.", style="List Bullet")
    d.add_paragraph("CC-SEC-2 (SHOULD) Audit logs should go to our SIEM.", style="List Bullet")
    path = tmp_path / "tender.docx"
    d.save(path)
    doc = parse_rfp(path)
    assert doc.title == "City Council AI Tender"
    assert [r.id for r in doc.requirements] == ["CC-SEC-1", "CC-SEC-2"]
    assert doc.requirements[1].priority == Priority.SHOULD


def _minimal_pdf(lines: list[str]) -> bytes:
    """Hand-built one-page PDF with one text line per entry (no extra dependency)."""
    ops = ["BT", "/F1 11 Tf", "14 TL", "50 780 Td"]
    for line in lines:
        safe = line.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        ops.append(f"({safe}) Tj T*")
    ops.append("ET")
    stream = "\n".join(ops).encode()
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] "
        b"/Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
        b"<< /Length %d >>\nstream\n" % len(stream) + stream + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out = b"%PDF-1.4\n"
    offsets = []
    for i, obj in enumerate(objects, start=1):
        offsets.append(len(out))
        out += b"%d 0 obj\n" % i + obj + b"\nendobj\n"
    xref = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objects) + 1)
    out += b"".join(b"%010d 00000 n \n" % o for o in offsets)
    out += b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (
        len(objects) + 1,
        xref,
    )
    return out


def test_pdf_rfp(tmp_path):
    path = tmp_path / "tender.pdf"
    path.write_bytes(
        _minimal_pdf(
            [
                "Port Authority GPU Tender",
                "1. Hosting",
                "PA-H-1 (MUST) Capacity must be dedicated to the Authority",
                "and must not be shared.",
                "PA-H-2 (SHOULD) Private connectivity should be offered.",
            ]
        )
    )
    doc = parse_rfp(path)
    assert doc.title == "Port Authority GPU Tender"
    reqs = doc.requirements
    assert [r.id for r in reqs] == ["PA-H-1", "PA-H-2"]
    assert "not be shared" in reqs[0].text  # wrapped line joined
