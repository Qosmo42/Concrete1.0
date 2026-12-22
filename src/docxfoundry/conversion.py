"""Explicit conversion engines. Layout preservation and semantic reflow have different contracts."""

import base64
import mimetypes
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path
from urllib.parse import unquote
from zipfile import ZipFile

import pypdfium2 as pdfium

from .artifacts import RevisionConflict, output
from .document import objects, revision
from .engine import compile_source, finalize
from .pages import PDF_LOCK
from .pdf_import import import_pdf, opened_page, page_text
from .routes import ROUTES
from .sources import attach, recover
from .tools import pandoc, require
from .wordml import load_doc

CJK = re.compile(r"[\u3400-\u9fff\uf900-\ufaff\u3040-\u30ff\uac00-\ud7af]")


def _run(args, work, env=None):
    proc = subprocess.run(args, cwd=work, capture_output=True, env=env)
    diagnostic = proc.stderr.decode("utf-8", errors="replace").strip()
    if proc.returncode:
        raise RuntimeError(diagnostic or proc.stdout.decode(errors="replace") or f"{args[0]} failed")
    return diagnostic.splitlines()


def _article_source(src: Path, work: Path, start: int) -> Path:
    """Drop earlier complete sections only in a disposable typesetting copy."""
    if start == 1:
        return src
    doc = load_doc(src)
    body = doc.element.body
    breaks = body.xpath("./w:p[w:pPr/w:sectPr]")
    if start < 1 or start > len(breaks) + 1:
        raise ValueError(f"Choose a starting section between 1 and {len(breaks) + 1}")
    stop = breaks[start - 2]
    for element in list(body):
        body.remove(element)
        if element is stop:
            break
    dest = work / "article.docx"
    doc.save(str(dest))
    return dest


def _typeset(src: Path, tmp: Path, font: str | None, tex: str, toc: bool):
    markdown = src.suffix.lower() == ".md"
    if markdown:
        body = src.read_text(encoding="utf-8-sig")
        cjk = bool(CJK.search(body))
        cached_toc = False
        extended = set(re.findall(r"[\u0370-\u052f\u1f00-\u1fff\u2190-\u23ff]", body))
    else:
        with ZipFile(src) as archive:
            cjk = cached_toc = False
            extended: set[str] = set()
            for key in ("word/document.xml", "word/footnotes.xml", "word/endnotes.xml"):
                if key not in archive.namelist():
                    continue
                part = archive.read(key).decode("utf-8-sig")
                cached_toc |= bool(re.search(r">\s*TOC\s", part))
                cjk |= bool(CJK.search(part))
                extended.update(re.findall(r"[\u0370-\u052f\u1f00-\u1fff\u2190-\u23ff]", part))
    if font and re.search(r"[^\w .-]", font):
        raise ValueError("Use a font family name")
    compiler = require(tex)
    engine_dir = str(Path(compiler).parent)
    env = dict(os.environ, PATH=engine_dir + os.pathsep + os.environ.get("PATH", ""))
    header = tmp.parent / "layout.tex"
    header.write_text(
        r"""
\setlength{\emergencystretch}{2em}
\setlength{\parindent}{1.5em}
\setlength{\parskip}{0.22em plus 0.05em}
\renewcommand{\arraystretch}{1.18}
\setlength{\abovecaptionskip}{8pt}
\setlength{\belowcaptionskip}{5pt}
\clubpenalty=10000
\widowpenalty=10000
\displaywidowpenalty=10000
\raggedbottom
"""
        + (
            r"""
\setlength{\parindent}{2em}
\renewcommand{\figurename}{图}
\renewcommand{\tablename}{表}
\renewcommand{\contentsname}{目录}
\usepackage{xeCJKfntef}
\xeCJKDeclareCharClass{CJK}{"2160 -> "2188, "2460 -> "24FF}
\AtBeginDocument{\let\ul\CJKunderline}
"""
            if cjk
            else ""
        ),
        encoding="utf8",
    )
    args = [
        *pandoc(),
        "--from=markdown-raw_tex-raw_html-raw_attribute-latex_macros" if markdown else "--from=docx",
        "--to=latex",
        "--lua-filter=" + str(Path(__file__).resolve().parent / "assets" / "equations.lua"),
        "--standalone",
        "--sandbox",
        "--pdf-engine=" + tex,
        "--include-in-header=" + str(header),
        "-V",
        "papersize=a4",
        "-V",
        "fontsize=11pt",
        "-V",
        "linestretch=1.18",
        "-V",
        "geometry:top=26mm,bottom=27mm,left=25mm,right=25mm",
        "-V",
        "colorlinks=true",
        "-V",
        "linkcolor=black",
        "-V",
        "urlcolor=teal",
        "-V",
        "citecolor=black",
    ]
    if tex == "xelatex":
        args.append("--pdf-engine-opt=-no-shell-escape")
    if sys.platform == "win32" or (extended and sys.platform == "darwin"):
        args += ["-V", "mainfont=Times New Roman"]
    elif extended:
        # Latin Modern lacks Greek and Cyrillic text glyphs outside math mode.
        matcher = shutil.which("fc-match")
        if matcher:
            charset = " ".join(f"{ord(char):x}" for char in sorted(extended))
            family = subprocess.check_output(
                [matcher, "-f", "%{family[0]}", "serif:charset=" + charset], text=True
            ).strip()
            if family and re.fullmatch(r"[\w .-]+", family):
                args += ["-V", "mainfont=" + family]
    if toc:
        args.append("--toc")
    if cjk:
        family = font or (
            "SimSun"
            if sys.platform == "win32"
            else "Songti SC"
            if sys.platform == "darwin"
            else "Noto Serif CJK SC"
        )
        args += ["-V", "CJKmainfont=" + family, "-V", "CJKoptions=AutoFakeBold=1.4"]
    warnings = _run([*args, str(src), "-o", str(tmp)], tmp.parent, env)
    if cached_toc:
        warnings.append(
            "Word contents fields may contain old page numbers. Start at the first body section and use --toc to regenerate the outline."
        )
    missing = [x for x in warnings if "Missing character:" in x]
    if missing:
        raise ValueError(f"Missing glyphs in output. {sorted(set(missing))}")
    return dict(compiler=tex, warnings=warnings, layout="retypeset", cjk=cjk)


def _export(src, tmp, mode, font, tex, toc):
    if mode in ("latex", "article"):
        return _typeset(src, tmp, font, tex, toc)
    if mode == "word":
        pdf = finalize(src, tmp.parent / "word")
    else:
        load_doc(src)
        profile = (tmp.parent / "office-user").as_uri()
        _run(
            [
                require("soffice"),
                "-env:UserInstallation=" + profile,
                "--headless",
                "--convert-to",
                "pdf:writer_pdf_Export",
                "--outdir",
                str(tmp.parent),
                str(src),
            ],
            tmp.parent,
        )
        pdf = tmp.parent / (src.stem + ".pdf")
    if pdf != tmp:
        shutil.move(pdf, tmp)
    return dict(layout="native")


def _markdown(src: Path, tmp: Path):
    """Inline package media so moving the Markdown file does not break local images."""
    warnings = _run(
        [*pandoc(), "--sandbox", "-f", "docx", "-t", "gfm", "--wrap=none", str(src), "-o", str(tmp)],
        tmp.parent,
    )
    with ZipFile(src) as archive:

        def embed(match):
            target = unquote(match["name"])
            part = "word/" + target
            try:
                data = archive.read(part)
            except KeyError:
                warnings.append(f"Unresolved image: {target}")
                return match[0]
            mime = mimetypes.guess_type(target)[0] or "application/octet-stream"
            encoded = base64.b64encode(data).decode("ascii")
            return match["prefix"] + "data:" + mime + ";base64," + encoded

        pattern = r'(?P<prefix><img\b[^>]*?\bsrc="|!\[[^\]\n]*\]\()(?P<name>media/[^")\n]+)'
        text, count = re.subn(pattern, embed, tmp.read_text(encoding="utf8"))
        if count:
            tmp.write_text(text, encoding="utf8")
    return warnings


def convert(
    source: Path,
    dest: Path,
    mode: str,
    *,
    dpi: int = 200,
    language: str = "eng",
    font: str | None = None,
    tex: str = "xelatex",
    toc: bool = False,
    from_section: int = 1,
    expected: str | None = None,
    embed_source: bool = False,
) -> dict:
    src = source.resolve(strict=True)
    if mode not in ROUTES or ROUTES[mode] != (src.suffix.lower(), dest.suffix.lower()):
        raise ValueError(f"Choose a matching conversion from {ROUTES}")
    if embed_source and dest.suffix.lower() != ".pdf":
        raise ValueError("Only PDF exports can embed a source")
    if mode != "latex" and from_section != 1:
        raise ValueError("Section selection requires a Word manuscript")
    if mode not in ("latex", "article") and (toc or font is not None or tex != "xelatex"):
        raise ValueError("Typesetting options require LaTeX mode")
    if dpi <= 0 or tex not in ("xelatex", "tectonic"):
        raise ValueError("Use a positive dpi and a supported LaTeX engine")
    if mode in {"word", "reflow"} and sys.platform != "win32":
        raise RuntimeError("This conversion needs desktop Word on Windows")
    if mode == "ocr" and not re.fullmatch(r"[\w+.-]+", language):
        raise ValueError("Specify installed Tesseract languages such as chi_sim+eng")
    version = revision(src)
    if expected is not None and expected != version:
        raise RevisionConflict("Stale source revision")
    result: dict[str, object] = dict(mode=mode, source_revision=version, document=str(dest))
    with output(dest.absolute(), dest.suffix.lower()) as tmp:
        if dest.suffix.lower() == ".pdf":
            manuscript = src
            if mode in ("latex", "article"):
                manuscript = _article_source(src, tmp.parent, from_section)
                result["from_section"] = from_section
            result.update(_export(manuscript, tmp, mode, font, tex, toc))
            if embed_source:
                attach(tmp, src)
                result["embedded_source"] = src.suffix.lower()
            with PDF_LOCK, pdfium.PdfDocument(tmp) as pdf:
                result["pages"] = len(pdf)
        elif mode == "recover-md":
            recover(src, tmp)
        elif mode in ("word-tex", "md-tex"):
            result["warnings"] = _run(
                [
                    *pandoc(),
                    "--sandbox",
                    "--standalone",
                    "--wrap=none",
                    "-t",
                    "latex",
                    str(src),
                    "-o",
                    str(tmp),
                ],
                tmp.parent,
            )
            if mode == "word-tex" and objects(load_doc(src))["drawings"]:
                result["warnings"].append(
                    "The TeX file references external media. Supply the corresponding image files before compiling."
                )
        elif mode == "pdf-md":
            with PDF_LOCK, pdfium.PdfDocument(src) as pdf, tmp.open("w", encoding="utf8") as f:
                result["pages"] = len(pdf)
                missing = []
                for i in range(len(pdf)):
                    with opened_page(pdf, i) as page:
                        content = page_text(page)
                        if not content:
                            missing.append(i + 1)
                        f.write(f"<!-- page {i + 1} -->\n\n{content}\n\n")
                result["needs_ocr"] = missing
        elif mode == "markdown":
            result["warnings"] = _markdown(src, tmp)
        else:
            if mode == "recover-word":
                recover(src, tmp)
            elif mode in ("compose", "tex-word"):
                compile_source(src, tmp)
            elif mode == "layout":
                _run([require("pdf2docx"), "convert", str(src), "--docx_file=" + str(tmp)], tmp.parent)
            elif mode == "reflow":
                from .native import reflow_pdf

                reflow_pdf(src, tmp)
            else:
                result.update(import_pdf(src, tmp, mode, dpi, language))
            doc = load_doc(tmp)
            result["objects"] = objects(doc)
            result["paragraphs"] = len(doc.paragraphs)
        if revision(src) != version:
            raise RevisionConflict("Source changed during conversion")
    result["revision"] = revision(dest)
    return result
