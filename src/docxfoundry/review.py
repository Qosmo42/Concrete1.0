"""Assemble a portable report with a single trusted script, no remote resources."""

import base64
import json
from hashlib import sha256
from pathlib import Path

from .artifacts import write


def save(report: dict, dest: Path):
    assets = Path(__file__).with_name("assets")
    template = (assets / "review.html").read_text(encoding="utf8")
    script = (assets / "review.js").read_text(encoding="utf8")
    style = (assets / "review.css").read_text(encoding="utf8")
    digest = base64.b64encode(sha256(script.encode()).digest()).decode("ascii")
    data = json.dumps(report, ensure_ascii=False, separators=(",", ":")).replace("<", r"\u003c")
    html = template.replace("@@HASH@@", digest).replace("@@CSS@@", style).replace("@@JS@@", script)
    write(dest, html.replace("@@DATA@@", data))
