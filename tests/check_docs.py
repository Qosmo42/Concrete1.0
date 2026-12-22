"""Check rendered GitHub Pages links, navigation fragments and search targets offline."""
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from urllib.parse import unquote, urljoin, urlsplit

root = Path(__file__).resolve().parents[1]
site = root / "docs/_site"
home = "https://johannesbertens.github.io/macos-skills/"


class Page(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.ids = set()
        self.links = []
        self.feed(path.read_text(encoding="utf-8"))

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if "id" in values:
            self.ids.add(values["id"])
        for attr in ("src", "href"):
            if values.get(attr):
                self.links.append(values[attr])


pages = {file.relative_to(site).as_posix(): Page(file) for file in site.rglob("*.html")}
errors = []


def check(source, link):
    url = urlsplit(urljoin(home + source, link))
    if url.hostname != urlsplit(home).hostname:
        return
    path = unquote(url.path)
    if not path.startswith(urlsplit(home).path):
        errors.append(f"{source} outside project: {link}")
        return
    dest = path[len(urlsplit(home).path):]
    if not dest or dest.endswith("/"):
        dest += "index.html"
    if not (site / dest).is_file():
        errors.append(f"{source} missing target: {link}")
    elif url.fragment and dest in pages and unquote(url.fragment) not in pages[dest].ids:
        errors.append(f"{source} missing anchor: {link}")


for name, page in pages.items():
    for target in page.links:
        check(name, target)
for target in re.findall(r"\]\((https://johannesbertens.github.io/[^)]+)\)", (root / "README.md").read_text()):
    check("README.md", target)
index = json.loads((site / "assets/js/search-data.json").read_text())
for row in index.values():
    check("search", row["url"])
for source in (root / "docs").rglob("*.md"):
    if source.relative_to(root / "docs").parts[0] in ("vendor", "_site", ".bundle"):
        continue
    dest = source.relative_to(root / "docs").with_suffix(".html").as_posix()
    if dest not in pages:
        errors.append(f"Unpublished Markdown: {dest}")
if not index or errors:
    raise SystemExit("\n".join(errors) or "Empty search index")
print(f"Verified {len(pages)} HTML pages and {len(index)} search entries.")
