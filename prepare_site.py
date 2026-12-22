"""Prepare a clean Zensical site for GitHub project Pages. Run at the repo root."""
from collections import Counter
import json
from pathlib import Path
import re
import tomllib
from urllib.parse import unquote, urljoin, urlsplit
from xml.etree import ElementTree as ET

from bs4 import BeautifulSoup
from markdown import markdown
import yaml

CONFIG = tomllib.loads(Path("zensical.toml").read_text(encoding="utf-8"))
PROJECT = CONFIG["project"]
BASE = PROJECT["site_url"]
DOCS = Path(PROJECT["docs_dir"])
SITE = Path(PROJECT["site_dir"])
LANGS = CONFIG["coreint"]["search_languages"]
IMAGE = "assets/coreint-lite.png"


def check(condition, message):
    if not condition:
        raise SystemExit(message)


def route(path):
    if path.name == "index.md":
        return (path.parent.as_posix() + "/") if path.parent.parts else ""
    return path.with_suffix("").as_posix() + "/"


def localize(path, page):
    is_root = path == Path("index.md")
    lang = "en" if is_root else path.parts[0]
    check(lang in LANGS, f"{path}: invalid locale")
    page.html["lang"] = lang
    canonical = page.find("link", rel="canonical")
    check(canonical and canonical["href"] == BASE + route(path), f"{path}: canonical")
    description = CONFIG["coreint"]["descriptions"].get(path.as_posix())
    check(description, f"{path}: missing localized description")
    for tag in page.head.select('link[hreflang],meta[name="description"],meta[property^="og:"]'):
        tag.decompose()
    page.head.append(page.new_tag("meta", attrs={"name": "description", "content": description}))
    tags = {
        "title": page.title.get_text(strip=True),
        "description": description,
        "url": canonical["href"],
        "site_name": PROJECT["site_name"],
        "type": "website" if path.name == "index.md" else "article",
        "locale": {"zh": "zh_CN", "en": "en_US"}[lang],
        "image": BASE + IMAGE,
        "image:alt": "CoreInt-Lite 单核目标架构" if lang == "zh" else "CoreInt-Lite single-core design target",
    }
    for prop, value in tags.items():
        page.head.append(page.new_tag("meta", property="og:" + prop, content=value))

    # The language chooser and both homepages form one reciprocal group.
    suffix = Path("index.md") if is_root else Path(*path.parts[1:])
    alternates = {code: BASE + route(Path(code) / suffix) for code in LANGS}
    alternates["x-default"] = BASE if suffix == Path("index.md") else alternates["en"]
    for code, href in alternates.items():
        page.head.append(page.new_tag("link", rel="alternate", hreflang=code, href=href))


def promote_anchors(path, source, page):
    """Keep GitHub name anchors in Markdown. On Pages the heading owns the ID."""
    changes = {}
    ids = set()
    for tag in source.select("a[name]"):
        key = tag["name"]
        check(re.fullmatch(r"[a-z][a-z0-9-]*", key) and key == tag.get("id") and key not in ids,
              f"{path}: invalid or duplicate anchor {key}")
        ids.add(key)
        node = page.find(id=key)
        check(node, f"{path}: missing anchor {key}")
        if node.name in ("h2", "h3", "h4", "h5", "h6"):
            continue  # Already promoted by a previous run.
        check(node.name == "a" and node.get("name") == key, f"{path}: anchor collision {key}")
        marker = node.parent if node.parent.name == "p" else node
        heading = marker.find_next_sibling()
        check(heading and heading.name in ("h2", "h3", "h4", "h5", "h6") and heading.get("id"),
              f"{path}: {key} must precede a heading")
        old = heading["id"]
        changes[old] = key
        heading["id"] = key
        node.decompose()
        if marker.name == "p" and not marker.get_text(strip=True) and not marker.find():
            marker.decompose()
    return ids, changes


def read_pages():
    sources, pages, anchors, changes = {}, {}, {}, {}
    for file in sorted(DOCS.rglob("*.md")):
        path = file.relative_to(DOCS)
        raw = markdown(file.read_text(encoding="utf-8"), extensions=["tables", "fenced_code"])
        source = sources[path.as_posix()] = BeautifulSoup(raw, "html.parser")
        url = route(path)
        output = SITE / url / "index.html"
        page = pages[url] = BeautifulSoup(output.read_text(encoding="utf-8"), "html.parser")
        localize(path, page)
        check(len(page.select("h1")) == 1, f"{path}: expected one H1")
        anchors[path], changes[url] = promote_anchors(path, source, page)
        duplicates = [k for k, v in Counter(n["id"] for n in page.select("[id]")).items() if v > 1]
        check(not duplicates, f"{path}: duplicate IDs {duplicates}")
    for path, ids in anchors.items():
        if path.parts[0] in LANGS:
            for lang in LANGS:
                peer = Path(lang, *path.parts[1:])
                check(anchors.get(peer) == ids, f"{path}: translation or anchor mismatch")
    return sources, pages, changes, anchors


def local_target(name, link):
    link = link.strip()
    check(not unquote(link).startswith(("/", "\\")), f"{name}: root-relative URL {link}")
    target = urlsplit(urljoin(BASE + name, link))
    if target.netloc != urlsplit(BASE).netloc:
        return None
    prefix = urlsplit(BASE).path
    path = unquote(target.path)
    check(path.startswith(prefix) and ".." not in Path(path).parts, f"{name}: outside site {link}")
    return path.removeprefix(prefix), unquote(target.fragment)


def check_links(items, root, changes=None):
    count = 0
    for name, page in items.items():
        for tag in page.select("[href], [src]"):
            attr = "href" if tag.has_attr("href") else "src"
            link = tag[attr]
            target = local_target(name, link)
            if target is None:
                continue
            key, fragment = target
            if key in items:
                # Zensical 0.1.7 intercepts links under hreflang URLs and drops
                # fragments. Let the browser follow explicit language links.
                if (root == SITE and tag.name == "a" and not tag.has_attr("target")
                        and key.split("/")[0] in LANGS
                        and key.split("/")[0] != name.split("/")[0]):
                    tag["target"] = "_self"
                if fragment:
                    # Includes the theme's section permalinks and both TOCs.
                    new_id = (changes or {}).get(key, {}).get(fragment, fragment)
                    if new_id != fragment:
                        tag[attr] = link.split("#", 1)[0] + "#" + new_id
                    check(items[key].find(id=new_id), f"{name}: broken anchor {link}")
            else:
                asset = root / key
                check(asset.is_file() and asset.resolve().is_relative_to(root.resolve())
                      and asset.suffix.lower() not in (".md", ".html"),
                      f"{name}: missing page or asset {link}")
            count += 1
    return count


def write_alternate_sitemaps(pages):
    """The theme requests sitemap.xml below each hreflang URL on page load."""
    namespace = "http://www.sitemaps.org/schemas/sitemap/0.9"
    for prefix in pages:
        if not prefix:
            continue  # Keep the project sitemap generated by Zensical.
        tree = ET.Element("urlset", xmlns=namespace)
        for url in sorted(pages):
            if url.startswith(prefix):
                ET.SubElement(ET.SubElement(tree, "url"), "loc").text = BASE + url
        ET.ElementTree(tree).write(SITE / prefix / "sitemap.xml", encoding="utf-8",
                                   xml_declaration=True)


def prepare_search(pages, changes, anchors):
    index = json.loads((SITE / "search.json").read_text(encoding="utf-8"))
    check(LANGS == ["en", "zh"], "Expected English and Chinese search")
    index["config"]["lang"] = LANGS
    locations = set()
    for item in index["items"]:
        url, sep, fragment = item["location"].partition("#")
        check(url in pages, f"Unknown search page {url}")
        if sep:
            key = changes[url].get(unquote(fragment), unquote(fragment))
            check(pages[url].find(id=key), f"Broken search anchor {url}#{key}")
            item["location"] = url + "#" + key
        locations.add(item["location"])
    for path, ids in anchors.items():
        for key in ids:
            check(route(path) + "#" + key in locations, f"{path}: missing search heading {key}")
    return index


def rows(pages, lang, kind, anchor):
    page = pages[f"{lang}/product/coreintnpu_{kind}/"]
    table = page.find(id=anchor).find_next("table")
    return [[td.get_text(strip=True) for td in row.select("td")] for row in table.select("tbody tr")]


def check_evidence(pages):
    for kind, key, count in (("product", "spec-peak", 4), ("evaluation", "eval-simulator", 6)):
        zh = rows(pages, "zh", kind, key)
        check(len(zh) == count and zh == rows(pages, "en", kind, key), f"{key}: table mismatch")
    article = [pages[f"{lang}/product/coreintnpu_evaluation/"].article for lang in LANGS]
    manifest = yaml.safe_load(Path("manifests/product-v0.1.yml").read_text(encoding="utf-8"))
    links = [{a["href"] for a in p.select('a[href^="https://github.com/CoreIntuition/"]')}
             for p in article]
    check(links[0] == links[1] and all(re.search(r"/(?:blob|commit)/[0-9a-f]{40}(?:/|$)", u)
                                       for u in links[0]), "Source revision links differ or float")
    for revision in manifest["reviewed_revisions"].values():
        prefix = f"https://github.com/{revision['repo']}/blob/{revision['sha']}/"
        check(any(u.startswith(prefix) for u in links[0]), f"Missing source evidence for {prefix}")
    hashes = [re.findall(r"\b[0-9a-f]{64}\b", p.get_text()) for p in article]
    check(len(hashes[0]) == 2 and hashes[0] == hashes[1], "Model SHA-256 mismatch")
    for model in manifest["models"]:
        revision = manifest["reviewed_revisions"][model["repo_key"]]
        url = f"https://github.com/{revision['repo']}/blob/{revision['sha']}/{model['path']}"
        for page in article:
            link = page.find("a", href=url)
            check(link and link.find_parent("tr") and model["sha256"] in link.find_parent("tr").get_text(),
                  f"Model does not match manifest: {model['path']}")
    commands = [re.findall(r"^ctest .+", p.get_text(), re.M) for p in article]
    check(len(commands[0]) == 5 and commands[0] == commands[1], "CTest command mismatch")


if __name__ == "__main__":
    sources, pages, changes, anchors = read_pages()
    raw = check_links(sources, DOCS)
    rendered = check_links(pages, SITE, changes)
    check((DOCS / IMAGE).is_file() and (SITE / IMAGE).is_file(), "Missing Open Graph image")
    check_evidence(pages)
    index = prepare_search(pages, changes, anchors)
    write_alternate_sitemaps(pages)
    for url, page in pages.items():
        (SITE / url / "index.html").write_text(str(page), encoding="utf-8")
    (SITE / "search.json").write_text(json.dumps(index, ensure_ascii=False), encoding="utf-8")
    print(f"OK: {len(pages)} pages, {raw} source links, {rendered} rendered links, "
          f"{len(index['items'])} search entries")
