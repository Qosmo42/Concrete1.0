# -*- coding: utf-8 -*-
"""把源程序前 30 页与后 30 页合并为一份 60 页的鉴别材料 PDF。"""
from __future__ import annotations

import sys
from pathlib import Path

def main() -> int:
    front, back, out = (Path(p) for p in sys.argv[1:4])
    out.parent.mkdir(parents=True, exist_ok=True)
    try:
        from pypdf import PdfReader, PdfWriter
    except ImportError:
        import fitz

        merged = fitz.open()
        for path in (front, back):
            with fitz.open(str(path)) as doc:
                merged.insert_pdf(doc)
        merged.save(str(out))
        total = merged.page_count
        merged.close()
        print("合并完成：%s（%d 页）" % (out.name, total))
        return 0
    writer = PdfWriter()
    for path in (front, back):
        reader = PdfReader(str(path))
        for page in reader.pages:
            writer.add_page(page)
    with out.open("wb") as fh:
        writer.write(fh)
    print("合并完成：%s（%d 页）" % (out.name, len(PdfReader(str(out)).pages)))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
