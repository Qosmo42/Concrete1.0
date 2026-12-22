from backend.app.services.reporting import inline, write_report


def test_inline_escapes_untrusted_markup():
    assert inline("<script> **bold** `field`") == (
        '&lt;script&gt; <b>bold</b> <font name="Courier">field</font>'
    )


def test_report_pdf(tmp_path):
    path = tmp_path / "report.pdf"
    write_report(
        path,
        "Sales & costs",
        "# Overview\n**Rows:** 6\n- Missing values",
        {"rows": 6, "missing": 1, "duplicates": 1},
    )
    assert path.read_bytes().startswith(b"%PDF-")
