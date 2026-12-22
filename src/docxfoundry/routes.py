"""Conversion formats, dependencies and names shared by all clients."""

import sys
from dataclasses import dataclass
from importlib.util import find_spec

from .tools import tool

WORD = ("Microsoft Word",)
PANDOC = ("pandoc|quarto",)
TYPESET = (*PANDOC, "xelatex|tectonic")


@dataclass(frozen=True, slots=True)
class Route:
    source: str
    target: str
    en: str
    zh: str
    requires: tuple[str, ...] = ()


CATALOG = {
    "word": Route(".docx", ".pdf", "Microsoft Word PDF", "Word 原生 PDF", WORD),
    "office": Route(".docx", ".pdf", "LibreOffice PDF", "LibreOffice PDF", ("soffice",)),
    "latex": Route(".docx", ".pdf", "Typeset PDF", "学术排版 PDF", TYPESET),
    "layout": Route(".pdf", ".docx", "Rebuild layout", "还原版面", ("pdf2docx",)),
    "reflow": Route(".pdf", ".docx", "Word Reflow", "Word 重排", WORD),
    "text": Route(".pdf", ".docx", "Editable text", "可编辑文字"),
    "facsimile": Route(".pdf", ".docx", "Page images", "逐页图像"),
    "ocr": Route(".pdf", ".docx", "OCR", "文字识别", ("tesseract",)),
    "markdown": Route(".docx", ".md", "Markdown", "Markdown", PANDOC),
    "compose": Route(".md", ".docx", "Editable Word", "可编辑 Word", PANDOC),
    "article": Route(".md", ".pdf", "Typeset PDF", "学术排版 PDF", TYPESET),
    "md-tex": Route(".md", ".tex", "LaTeX source", "LaTeX 源文件", PANDOC),
    "word-tex": Route(".docx", ".tex", "LaTeX source", "LaTeX 源文件", PANDOC),
    "tex-word": Route(".tex", ".docx", "Word from LaTeX", "LaTeX 转 Word", PANDOC),
    "pdf-md": Route(".pdf", ".md", "Markdown text", "提取 Markdown"),
    "recover-word": Route(".pdf", ".docx", "Original DOCX", "恢复内嵌 Word"),
    "recover-md": Route(".pdf", ".md", "Original Markdown", "恢复内嵌 Markdown"),
}

ROUTES = {name: (r.source, r.target) for name, r in CATALOG.items()}


def _word_installed():
    if sys.platform != "win32" or not find_spec("win32com"):
        return False
    import winreg

    try:
        with winreg.OpenKey(winreg.HKEY_CLASSES_ROOT, r"Word.Application\CLSID"):
            return True
    except OSError:
        return False


def capabilities():
    tools = {}
    issues = {}
    for route in CATALOG.values():
        for requirement in route.requires:
            for name in requirement.split("|"):
                if name in tools or name in WORD:
                    continue
                try:
                    tools[name] = tool(name)
                except (ValueError, OSError) as exc:
                    issues[name] = str(exc)
                    tools[name] = None
    installed = {k for k, v in tools.items() if v}
    if _word_installed():
        installed.update(WORD)
    routes = {}
    for name, route in CATALOG.items():
        missing = [r for r in route.requires if installed.isdisjoint(r.split("|"))]
        routes[name] = dict(
            source=route.source,
            target=route.target,
            labels=[route.en, route.zh],
            available=not missing,
            missing=missing,
            external=bool(route.requires),
        )
    return dict(platform=sys.platform, tools=tools, issues=issues, routes=routes)
