# SPDX-License-Identifier: GPL-3.0-or-later
# See COPYING in this directory. Distributed without warranty.
"""Make a local A/B or A/B/C decision page from stills or proposed paths. Standard library only."""
import argparse
import base64
from html import escape
import json
import math
from pathlib import Path
import sys


def caption(obj, key):
    value = obj.get(key)
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"Missing text for {key}")
    return escape(value.strip())


def coordinate(value, low=0, high=1):
    if type(value) not in (int, float) or not math.isfinite(value) or not low <= value <= high:
        raise ValueError(f"Expected a finite number in [{low}, {high}]")
    return float(value)


def image_uri(path):
    data = path.read_bytes()
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        kind = "png"
    elif data.startswith(b"\xff\xd8\xff"):
        kind = "jpeg"
    elif data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        kind = "webp"
    else:
        raise ValueError(f"Use a PNG, JPEG or WebP still: {path.name}")
    return f'data:image/{kind};base64,' + base64.b64encode(data).decode("ascii")


def routes(paths):
    if not isinstance(paths, list):
        raise ValueError("paths must be an array of polylines")
    curves = []
    for path in paths:
        if not isinstance(path, list) or len(path) < 2:
            raise ValueError("Each route needs at least two [x,y] pairs")
        points = []
        for pair in path:
            if not isinstance(pair, list) or len(pair) != 2:
                raise ValueError("Each point must be an [x,y] pair")
            x, y = (coordinate(n) * 1000 for n in pair)
            points.append(f"{x:.3f},{y:.3f}")
        if len(set(points)) < 2:
            raise ValueError("A route must have length")
        pts = " ".join(points)
        curves.append(f'<polyline class="halo" points="{pts}"/><polyline points="{pts}"/>')
    if not curves:
        return ""
    return '<svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">' + "".join(curves) + "</svg>"


def zoom_transform(focus):
    if not isinstance(focus, list) or len(focus) != 3:
        raise ValueError("focus must be [x,y,zoom]")
    x, y, zoom = coordinate(focus[0]), coordinate(focus[1]), coordinate(focus[2], 1.1, 6)

    def offset(c):
        return 100 * max(1 - zoom, min(0, 0.5 - zoom * c))

    return f"translate({offset(x):.5f}%,{offset(y):.5f}%) scale({zoom})"


def page(spec, folder):
    if not isinstance(spec, dict):
        raise ValueError("Expected a JSON object")
    question = caption(spec, "question")
    keys = ("a", "b", "c") if "c" in spec else ("a", "b")
    compare = "views" in spec
    views = spec.get("views", [{}])
    if not isinstance(views, list) or not views:
        raise ValueError("views must contain at least one named comparison")
    if compare and "reference" in spec:
        raise ValueError("Use reference with the single view layout")
    pictures, labels, signatures = {}, {}, {}
    for key in keys:
        option = spec.get(key)
        if not isinstance(option, dict):
            raise ValueError(f"Missing option {key}")
        if compare and ("image" in option or "paths" in option):
            raise ValueError("Specify images in views only for a multi-view comparison")
        labels[key] = (caption(option, "title"), caption(option, "effect"))
        signatures[key] = []

    def picture(filename):
        if not isinstance(filename, str) or not filename.strip():
            raise ValueError("Each view needs an image for every option")
        file = (folder / filename).resolve(strict=True)
        if file not in pictures:
            pictures[file] = image_uri(file)
        return pictures[file]

    reference = picture(spec["reference"]) if spec.get("reference") is not None else None
    have_routes = False
    sections = []
    for view in views:
        if not isinstance(view, dict):
            raise ValueError("Each view must be an object")
        if compare and "c" in view and "c" not in keys:
            raise ValueError("Missing option c")
        heading = f'<h2>{caption(view,"title")}</h2>' if compare else ""
        zoom = zoom_transform(view.get("focus", spec.get("focus", [.5, .5, 2])))
        cards = []
        for key in (("reference",) if reference else ()) + keys:
            if key == "reference":
                label, title, effect, uri, overlay = "参考", "原图", "对照候选走向。", reference, ""
            else:
                label = key.upper()
                title, effect = labels[key]
                option = spec[key]
                uri = picture(view.get(key) if compare else option.get("image", spec.get("reference")))
                overlay = routes(option.get("paths", []))
                have_routes |= bool(overlay)
                if reference == uri and not overlay:
                    raise ValueError("Proposed readings of the original need paths")
                signatures[key].append((uri, overlay))
            cards.append(f"""<article><h3><b>{label}</b>{title}</h3>
<div class="window"><div class="stack"><img src="{uri}" alt="{label} · {title}">{overlay}</div></div>
<p>{effect}</p></article>""")
        sections.append(f'{heading}<section style="--zoom:{zoom}">{"".join(cards)}</section>')
    if len({tuple(sig) for sig in signatures.values()}) != len(keys):
        raise ValueError("Options must differ in at least one view")
    letters = "、".join(k.upper() for k in keys)
    marks = ('<input type="checkbox" id="routes" checked><label for="routes"> 显示虚线推测路径</label>'
             if have_routes else "")
    return f"""<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<title>{question}</title><style>{CSS}
#detail:checked ~ section .stack {{transform:var(--zoom)}}
section {{grid-template-columns:repeat({len(cards)},minmax(0,1fr))}}
@media(max-width:740px){{section{{grid-template-columns:1fr}}}}
</style><main><header>TRESSFORM　/　造型对照</header><h1>{question}</h1>
<input type="checkbox" id="detail"><label for="detail"> 同步放大局部</label> {marks}
{''.join(sections)}
<footer>请回到对话中回答 {letters}，或描述你想保留的部分。这里的开关只用于看图。</footer>
</main></html>"""


CSS = """
*{box-sizing:border-box}body{margin:0;background:#f4f4f8;color:#242441;font:16px/1.6 system-ui,sans-serif}
main{max-width:1500px;margin:auto;padding:3vw}header{letter-spacing:.125em;font-size:13px;color:#585789;font-weight:bold}
h1{font-size:clamp(20px,2.5vw,32px);margin:6px 0 14px}input{accent-color:#493a98;cursor:pointer}
label{font-size:15px;cursor:pointer;margin-right:16px}section{display:grid;gap:16px;margin:20px 0}
article{overflow:hidden;background:white;border-radius:14px;border:1px solid #d9daea}
h2{font-size:20px;margin:26px 0 0}h3{font-size:18px;margin:14px 16px}b{padding:3px 9px;background:#e7e8ee;border-radius:6px;margin-right:10px}
b{background:#e5eaf8;color:#35457b}
p{margin:14px 18px}footer{color:#565976;font-size:14px}.window{overflow:hidden;background:#f8f8fa}
.stack{position:relative;transform-origin:0 0}img{display:block;width:100%;height:auto}
svg{position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none}
polyline{fill:none;stroke:#b8271d;stroke-width:2;stroke-dasharray:6 5;stroke-linecap:round;vector-effect:non-scaling-stroke}
.halo{stroke:white;stroke-width:4;opacity:.9}
#routes:not(:checked) ~ section svg{display:none}
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("spec", type=Path)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else None)
    try:
        if args.out.suffix.lower() != ".html":
            raise ValueError("Use a new .html output file")
        data = json.loads(args.spec.read_text(encoding="utf-8-sig"))
        html = page(data, args.spec.resolve().parent)
        output_path = str(args.out.resolve())
        with args.out.open("x", encoding="utf-8") as stream:
            stream.write(html)
    except (ValueError, OSError, OverflowError) as error:
        parser.error(str(error))

    # A legacy output pipe may not support the path. Leave Blender's stdout settings intact.
    try:
        print(output_path)
    except UnicodeEncodeError:
        print(output_path.encode("ascii", "backslashreplace").decode("ascii"))


if __name__ == "__main__":
    main()
