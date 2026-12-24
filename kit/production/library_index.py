"""Rebuild derived views from authored files without modifying originals."""

import json, os, tempfile, hashlib
from pathlib import Path
from urllib.parse import quote
from vault_paths import location

ORIGINALS = "KyronixStudiosVFX Originals"
STUDIO = "KyronixStudiosVFX Studio"


def publish(path, obj):
    payload = (
        obj
        if isinstance(obj, str)
        else json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    ).encode()
    if path.exists() and path.read_bytes() == payload:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        f.write(payload)
    try:
        os.replace(f.name, path)
    finally:
        Path(f.name).unlink(missing_ok=True)


def sources(root):
    return sorted(
        p
        for p in (root / "Roblox Files" / ORIGINALS).glob("*/source.json")
        if p.resolve().is_relative_to(root)
    )


def stamp(root):
    return [
        [p.parent.name, p.stat().st_size, p.stat().st_mtime_ns] for p in sources(root)
    ]


def layers(root):
    import components

    root = location(root)
    try:
        index = json.loads((root / "Catalog/Originals.json").read_bytes())
        if index["release"] == components.RELEASE and index["stamp"] == stamp(root):
            data = (root / STUDIO / "Components.json").read_bytes()
            if hashlib.sha256(data).hexdigest() == index["layerHash"]:
                return json.loads(data)
    except (OSError, ValueError, KeyError, TypeError):
        pass
    return list(components.collection(root))


def refresh(folder=None):
    import components

    root = location(folder)
    for target in (root / "Catalog", root / STUDIO):
        if not target.resolve().is_relative_to(root):
            raise ValueError("External index folder")
    before = stamp(root)
    rows = list(components.collection(root))
    pages = {}
    cards = []
    for p in sources(root):
        title = p.parent.name
        s = json.loads(p.read_bytes())
        relative = p.parent.relative_to(root).as_posix()

        def file(name):
            return relative + "/" + name if (p.parent / name).is_file() else None

        still = file("studio.jpg") or file("hero.png")
        movie = file(title + ".mp4") or file("preview.mp4")
        group = (
            "Weapons"
            if s.get("weapon")
            else "Portals and worlds"
            if s.get("world")
            else "Shots and shadows"
            if title
            in ("Hellwake", "Rift Lance", "Midnight Hand Vortex", "Crimson Crosscut")
            or s.get("shot")
            else "Spells and impacts"
        )
        card = dict(
            title=title,
            group=group,
            note=ORIGINALS + "/" + title + ".md",
            source=file("source.json"),
            model=file(s["name"] + ".rbxmx"),
            place=file(title + ".rbxlx"),
            image=still,
            movie=movie,
            seconds=s["duration"],
            layers=len(s["layers"]),
        )
        cards.append(card)
        body = f"### [[{ORIGINALS}/{title}|{title}]]\n\n"
        if still:
            body += f"![[{still}|470]]\n\n"
        body += f"{s['duration']:.2f} s · {len(s['layers'])} layers"
        for label, key in [
            ("Watch", "movie"),
            ("Model", "model"),
            ("Design", "source"),
            ("Play", "place"),
        ]:
            if card[key]:
                body += f" · [{label}]({quote(card[key])})"
        pages.setdefault(group, []).append(body + "\n")
    if stamp(root) != before:
        raise ValueError("Designs changed while indexing. Retry refresh.")
    header = "# Visual library\n\n[[Getting started]] · [[VFX Library]] · [[KyronixStudiosVFX Studio/Motion Library|Motion strips]]\n\n"
    header += " · ".join(f"[[#{name}]]" for name in sorted(pages))
    gallery = (
        header
        + "\n\n"
        + "\n".join(
            "## " + name + "\n\n" + "\n".join(pages[name]) for name in sorted(pages)
        )
    )
    publish(root / "Visual library.md", gallery)
    target = root / STUDIO / "Components.json"
    publish(target, rows)
    publish(
        root / "Catalog/Originals.json",
        dict(
            release=components.RELEASE,
            stamp=before,
            layerHash=hashlib.sha256(target.read_bytes()).hexdigest(),
            items=cards,
        ),
    )
    return dict(
        originals=len(cards),
        layers=len(rows),
        movies=sum(bool(x["movie"]) for x in cards),
    )


def issues(folder):
    import components

    root = location(folder)
    try:
        index = json.loads((root / "Catalog/Originals.json").read_bytes())
        if index["release"] != components.RELEASE:
            return ["Refresh the original effects catalog"]
        errors = []
        if [x[:2] for x in index["stamp"]] != [x[:2] for x in stamp(root)]:
            errors.append("Refresh added or changed designs")
        if (
            hashlib.sha256((root / STUDIO / "Components.json").read_bytes()).hexdigest()
            != index["layerHash"]
        ):
            errors.append("Component index changed. Run refresh.")
        for card in index["items"]:
            for key in ("source", "note", "model", "movie", "image", "place"):
                if not card[key] and key == "place":
                    continue
                if not card[key] or not (root / card[key]).is_file():
                    errors.append(card["title"] + " missing " + key)
        return errors
    except (OSError, ValueError, TypeError, KeyError) as e:
        return ["Check the visual library and run refresh. " + str(e)]
