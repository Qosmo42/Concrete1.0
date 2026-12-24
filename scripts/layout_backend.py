# -*- coding: utf-8 -*-
"""排版后端抽象：读取 DOCX 的真实分页页数/行数/图片数/页眉，以及导出 PDF。

后端选择：
  1) word        —— 本机装了 Microsoft Word 时优先（Word 的排版是软著材料页数的权威口径）；
  2) libreoffice —— 没装 Word 但有 LibreOffice 时，用无头模式转 PDF 分页（Windows 常见路径自动探测）。
两套环境都能跑通；返回结果里的 engine 字段标明实际后端，报告里会原样写出。

文字行数口径：
  - word：Word 的 ComputeStatistics(1)（段落折行后的排版行）；
  - libreoffice：对导出的 PDF 逐页用 PyMuPDF 统计文本行（按 span 基线成行）。
代码文档在两种后端下行数都约等于物理行数（每个代码行就是一个段落），每页约 56~58 行。
"""
from __future__ import annotations

import base64
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

WORD_SCRIPT = r'''
$ErrorActionPreference = "Stop"
$items = Get-Content -Raw -Encoding UTF8 '__MANIFEST__' | ConvertFrom-Json
$word = $null
try {
  $word = New-Object -ComObject Word.Application
  $word.Visible = $false
  $word.DisplayAlerts = 0
  $result = @()
  foreach ($p in $items) {
    $doc = $word.Documents.Open($p, $false, $true)
    $doc.Repaginate()
    $result += [pscustomobject]@{
      path = $p
      pages = $doc.ComputeStatistics(2)
      lines = $doc.ComputeStatistics(1)
      images = $doc.InlineShapes.Count
      header = $doc.Sections.Item(1).Headers.Item(1).Range.Text.Trim()
    }
    $doc.Close($false)
  }
  $result | ConvertTo-Json -Compress
} finally {
  if ($word) { $word.Quit(); [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($word) }
}
'''

EXPORT_SCRIPT = r'''
$ErrorActionPreference = "Stop"
$items = Get-Content -Raw -Encoding UTF8 '__MANIFEST__' | ConvertFrom-Json
$word = $null
try {
  $word = New-Object -ComObject Word.Application
  $word.Visible = $false
  $word.DisplayAlerts = 0
  foreach ($it in $items) {
    $doc = $word.Documents.Open($it.src, $false, $true)
    $doc.ExportAsFixedFormat($it.dst, 17)
    $doc.Close($false)
    Write-Output ("EXPORTED " + $it.name)
  }
} finally {
  if ($word) { $word.Quit(); [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($word) }
}
'''

_backend_cache: list[str] = []


def soffice_exe() -> str | None:
    exe = shutil.which("soffice") or shutil.which("soffice.com")
    if exe:
        return exe
    for cand in (
        r"C:\Program Files\LibreOffice\program\soffice.com",
        r"C:\Program Files\LibreOffice\program\soffice.exe",
        r"D:\LibreOffice\program\soffice.com",
        r"D:\LibreOffice\program\soffice.exe",
    ):
        if Path(cand).exists():
            return cand
    return None


def word_available() -> bool:
    if os.name != "nt":
        return False
    try:
        import winreg  # type: ignore

        with winreg.OpenKey(winreg.HKEY_CLASSES_ROOT, r"Word.Application\CLSID") as key:
            clsid = winreg.QueryValue(key, None)
        with winreg.OpenKey(winreg.HKEY_CLASSES_ROOT, "CLSID\\" + clsid + r"\LocalServer32") as key:
            cmd = winreg.QueryValue(key, None)
        cmd = str(cmd).strip()
        exe = cmd.split('"')[1] if cmd.startswith('"') else cmd.split(" ")[0]
        return Path(exe).exists()
    except Exception:
        pass
    for cand in (
        r"C:\Program Files\Microsoft Office\Root\Office16\WINWORD.EXE",
        r"C:\Program Files (x86)\Microsoft Office\Root\Office16\WINWORD.EXE",
        r"C:\Program Files\Microsoft Office\Office16\WINWORD.EXE",
    ):
        if Path(cand).exists():
            return True
    return False


def detect_backend() -> str:
    """返回实际可用的排版后端：word 优先，其次 libreoffice。"""
    if _backend_cache:
        return _backend_cache[0]
    if word_available():
        _backend_cache.append("word")
    elif soffice_exe():
        _backend_cache.append("libreoffice")
    else:
        raise RuntimeError("未找到可用的排版后端：需要 Microsoft Word，或 LibreOffice（soffice）。")
    return _backend_cache[0]


def _run_encoded(script: str) -> str:
    encoded = base64.b64encode(script.encode("utf-16-le")).decode("ascii")
    shell = shutil.which("pwsh") or shutil.which("powershell") or "powershell"
    out = subprocess.run(
        [shell, "-NoProfile", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded],
        capture_output=True, text=True, encoding="utf-8", errors="replace",
    )
    return (out.stdout or "") + "\n" + (out.stderr or "")


def _parse_json_payload(text: str):
    for line in reversed((text or "").strip().splitlines()):
        line = line.strip()
        if line.startswith("{") or line.startswith("["):
            data = json.loads(line)
            return data if isinstance(data, list) else [data]
    raise RuntimeError("后端没有返回可解析的结果：" + text[-500:])


def _docx_meta(path: str) -> dict:
    """用 python-docx 读取不依赖排版引擎的信息：页眉文本、图片数、段落数。"""
    try:
        from docx import Document

        doc = Document(path)
        header = ""
        try:
            header = doc.sections[0].header.paragraphs[0].text
        except Exception:
            pass
        return {"header": header, "images": len(doc.inline_shapes), "paragraphs": len(doc.paragraphs)}
    except Exception:
        return {"header": "", "images": 0, "paragraphs": 0}


def _pdf_text_lines(pdf_path: str) -> list[int]:
    """逐页统计 PDF 里的文本行数（按字体 span 的基线聚成行）。"""
    try:
        try:
            import pymupdf as fitz  # PyMuPDF 新版导入名
        except Exception:
            import fitz  # 旧版兼容
    except Exception:
        return []
    counts: list[int] = []
    with fitz.open(pdf_path) as doc:
        for page in doc:
            data = page.get_text("dict")
            rows: set[int] = set()
            for block in data.get("blocks", []):
                if block.get("type", 0) != 0:
                    continue
                for line in block.get("lines", []):
                    spans = line.get("spans", [])
                    text = "".join(str(s.get("text", "")) for s in spans).strip()
                    if not text:
                        continue
                    y = round(float(line.get("bbox", [0, 0, 0, 0])[3]), 0)
                    rows.add(int(y))
            counts.append(len(rows))
    return counts


def _libreoffice_to_pdf(srcs: list[str], out_dir: Path) -> list[Path]:
    """批量把 DOCX 转成 PDF（用临时 ASCII 文件名，规避中文路径/重名问题），返回按输入顺序的 PDF 路径。"""
    soffice = soffice_exe()
    if not soffice:
        raise RuntimeError("未找到 LibreOffice（soffice）")
    stage = Path(tempfile.mkdtemp(prefix="lo-src-"))
    out_dir.mkdir(parents=True, exist_ok=True)
    pairs: list[tuple[Path, Path]] = []
    try:
        for i, src in enumerate(srcs):
            name = "doc-%03d.docx" % i
            staged = stage / name
            shutil.copyfile(src, staged)
            pairs.append((staged, out_dir / ("doc-%03d.pdf" % i)))
        profile = Path(tempfile.mkdtemp(prefix="lo-profile-"))
        cmd = [soffice, "--headless", "--norestore", "--convert-to", "pdf", "--outdir", str(out_dir),
               "-env:UserInstallation=" + profile.as_uri()]
        cmd += [str(p[0]) for p in pairs]
        subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=600)
        result: list[Path] = []
        for _, pdf in pairs:
            if not pdf.exists():
                raise RuntimeError("LibreOffice 没有产出 PDF：" + str(pdf))
            result.append(pdf)
        shutil.rmtree(profile, ignore_errors=True)
        return result
    finally:
        shutil.rmtree(stage, ignore_errors=True)


def measure_many(paths: list[str]) -> list[dict]:
    """测量一批 DOCX。返回列表，每项：{path, pages, lines, images, header, paragraphs, engine}。"""
    backend = detect_backend()
    if backend == "word":
        work = Path(tempfile.mkdtemp(prefix="layout-word-"))
        try:
            manifest = work / "manifest.json"
            manifest.write_text(json.dumps(paths, ensure_ascii=False), encoding="utf-8")
            script = WORD_SCRIPT.replace("__MANIFEST__", str(manifest).replace("\\", "/"))
            data = _parse_json_payload(_run_encoded(script))
            for item in data:
                item["engine"] = "word"
            return data
        finally:
            shutil.rmtree(work, ignore_errors=True)

    # libreoffice：转 PDF 后分页；行数来自 PDF 文本行；页眉/图片来自 python-docx
    out_dir = Path(tempfile.mkdtemp(prefix="layout-lo-"))
    try:
        pdfs = _libreoffice_to_pdf(paths, out_dir)
        result: list[dict] = []
        for src, pdf in zip(paths, pdfs):
            try:
                from pypdf import PdfReader

                pages = len(PdfReader(str(pdf)).pages)
            except Exception:
                import fitz

                with fitz.open(str(pdf)) as doc:
                    pages = doc.page_count
            meta = _docx_meta(src)
            lines = sum(_pdf_text_lines(str(pdf)))
            result.append({
                "path": src, "pages": pages, "lines": lines, "images": meta["images"],
                "header": meta["header"], "paragraphs": meta["paragraphs"], "engine": "libreoffice",
            })
        return result
    finally:
        shutil.rmtree(out_dir, ignore_errors=True)


def export_pdfs(items: list[dict]) -> tuple[bool, str]:
    """把 DOCX 导出为 PDF。items: [{name, src, dst}]。返回 (成功, 说明)。"""
    backend = detect_backend()
    if backend == "word":
        work = Path(tempfile.mkdtemp(prefix="layout-export-"))
        try:
            manifest = work / "manifest.json"
            manifest.write_text(json.dumps(items, ensure_ascii=False), encoding="utf-8")
            script = EXPORT_SCRIPT.replace("__MANIFEST__", str(manifest).replace("\\", "/"))
            out = _run_encoded(script)
            ok = all(Path(it["dst"]).exists() for it in items)
            return ok, "word 后端：" + ("、".join(l.strip()[9:] for l in out.splitlines() if l.strip().startswith("EXPORTED ")) or out[-300:])
        finally:
            shutil.rmtree(work, ignore_errors=True)

    # libreoffice：输出到临时目录，再改名复制到目标名（中文文件名由 Python 处理）
    out_dir = Path(tempfile.mkdtemp(prefix="layout-export-lo-"))
    try:
        pdfs = _libreoffice_to_pdf([it["src"] for it in items], out_dir)
        for it, pdf in zip(items, pdfs):
            dst = Path(it["dst"])
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(pdf, dst)
        return True, "libreoffice 后端：已导出 %d 份 PDF" % len(items)
    except Exception as exc:
        return False, "导出失败：" + str(exc)
    finally:
        shutil.rmtree(out_dir, ignore_errors=True)
