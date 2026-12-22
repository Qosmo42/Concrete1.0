"""Bundle the offline demo as a single HTML file, retaining font licenses and CSP."""

import argparse
import re
from base64 import b64encode
from hashlib import sha256
from html import escape
from pathlib import Path

DOCS = Path(__file__).resolve().parents[1] / "docs"


def digest(text):
    return "'sha256-" + b64encode(sha256(text.encode()).digest()).decode() + "'"


def data(path, mime):
    return f"data:{mime};base64," + b64encode(path.read_bytes()).decode()


def build():
    html = (DOCS / "index.html").read_text(encoding="utf-8")
    css = (DOCS / "assets/style.css").read_text(encoding="utf-8")
    fonts = DOCS / "assets/fonts"
    for font in fonts.glob("*.ttf"):
        css = css.replace("fonts/" + font.name, data(font, "font/ttf"))
    notices = "\n\n".join(p.read_text(encoding="utf-8") for p in sorted(fonts.glob("*.txt")))
    html = html.replace("assets/mark.svg", data(DOCS / "assets/mark.svg", "image/svg+xml"))
    html = html.replace('<link rel="stylesheet" href="assets/style.css">', f"<style>{css}</style>")
    files = re.findall(r'<script defer src="(.*?)"></script>', html)
    html = re.sub(r'  <script defer src=".*?"></script>\n', "", html)
    script = "\n".join((DOCS / path).read_text(encoding="utf-8") for path in files)
    if not files or "</script" in script.lower():
        raise ValueError("Unsupported script markup.")
    html = html.replace("script-src 'self'", "script-src " + digest(script))
    html = html.replace("style-src 'self'", "style-src " + digest(css))
    footer = f'<template id="font-notices"><pre>{escape(notices)}</pre></template>'
    return html.replace("</body>", f"{footer}\n<script>{script}</script>\n</body>")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, nargs="?", default=Path("Keyprint.html"))
    destination = parser.parse_args().output
    destination.write_text(build(), encoding="utf-8", newline="\n")
    print(destination)
