"""Share the React entry point between Streamlit and the offline lab demo."""

import json

from anirank.results import load_results
from anirank.settings import DOCUMENTS, WEB


def render(source, results):
    if not results.get("picks"):
        raise ValueError("Empty snapshot")
    js = (WEB / "bundle.js").read_text()
    css = (WEB / "style.css").read_text()
    payload = json.dumps(dict(results, source=source)).replace("<", r"\u003c")
    return f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
    <title>AniRank · Anime recommendations</title>
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <style>{css}</style></head><body><div id="app"></div>
    <script>window.snapshot={payload}</script><script>{js}</script></body></html>"""


if __name__ == "__main__":
    data = load_results()
    (DOCUMENTS / "demo.html").write_text(render("Offline snapshot", data))
