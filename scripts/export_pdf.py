# -*- coding: utf-8 -*-
"""导出提交用 PDF：正式资料/*.docx 全部导出到 提交用PDF/，并把源程序前 30 页、后 30 页
两份 PDF 合并为一份 60 页的 源程序鉴别材料 PDF。

后端（layout_backend.py 自动选择）：有 Microsoft Word 用 Word 导出；没有则用 LibreOffice
无头模式转换（报告里会注明）。合并用 pypdf（或 PyMuPDF）。

用法：
  python export_pdf.py <…/软件著作权申请资料>
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from layout_backend import detect_backend, export_pdfs  # noqa: E402


def pdf_pages(path: Path) -> int:
    try:
        from pypdf import PdfReader
        return len(PdfReader(str(path)).pages)
    except ImportError:
        import fitz
        with fitz.open(str(path)) as doc:
            return doc.page_count


def merge_pdfs(paths: list[Path], out: Path) -> int:
    out.parent.mkdir(parents=True, exist_ok=True)
    try:
        from pypdf import PdfReader, PdfWriter
        writer = PdfWriter()
        for p in paths:
            for page in PdfReader(str(p)).pages:
                writer.add_page(page)
        with out.open("wb") as fh:
            writer.write(fh)
    except ImportError:
        import fitz
        merged = fitz.open()
        for p in paths:
            with fitz.open(str(p)) as doc:
                merged.insert_pdf(doc)
        merged.save(str(out))
        merged.close()
    return pdf_pages(out)


def main() -> int:
    if len(sys.argv) < 2:
        raise SystemExit("用法：python export_pdf.py <…/软件著作权申请资料>")
    base = Path(sys.argv[1]).resolve()
    formal = base / "正式资料"
    out_dir = base / "提交用PDF"
    out_dir.mkdir(parents=True, exist_ok=True)
    docxs = sorted(formal.glob("*.docx"))
    if not docxs:
        raise SystemExit("正式资料目录没有 DOCX：" + str(formal))

    engine = detect_backend()
    items = [{"name": p.name, "src": str(p), "dst": str(out_dir / (p.stem + ".pdf"))} for p in docxs]
    print("导出后端：%s，共 %d 份 DOCX" % (engine, len(docxs)))
    ok, message = export_pdfs(items)
    print(message)
    for it in items:
        dst = Path(it["dst"])
        if dst.exists():
            try:
                print("  %s -> %d 页" % (dst.name, pdf_pages(dst)))
            except Exception as exc:
                print("  %s 页数读取失败：%s" % (dst.name, exc))

    front = sorted(out_dir.glob("*-代码(前30页).pdf"))
    back = sorted(out_dir.glob("*-代码(后30页).pdf"))
    if front and back:
        name = front[0].name[:-len("-代码(前30页).pdf")]
        out = out_dir / (name + "-源程序鉴别材料(前30页+后30页).pdf")
        pages = merge_pdfs([front[0], back[0]], out)
        print("合并完成：%s（%d 页）" % (out.name, pages))
        if pages != 60:
            print("⚠ 合并结果不是 60 页，请检查前/后 30 页是否各为 30 页。")
            ok = False
    else:
        print("未找到 前30页/后30页 的 PDF，跳过合并。")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
