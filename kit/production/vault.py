"""Read only Obsidian catalog. No model execution or embedded instructions."""

import json, re, hashlib, math
from pathlib import Path
from urllib.parse import unquote
import numpy as np
from PIL import Image, ImageOps
import yaml


from vault_paths import location


def feature(path):
    with Image.open(path) as im:
        img = ImageOps.contain(im.convert("RGBA"), (32, 32))
    tile = Image.new("RGBA", (32, 32), (0, 0, 0, 0))
    tile.paste(img, ((32 - img.width) // 2, (32 - img.height) // 2))
    raw = np.array(tile, dtype=float) / 255
    alpha = raw[:, :, 3]
    rgb = raw[:, :, :3]
    base = np.median(np.concatenate([rgb[:, 0], rgb[:, -1], rgb[0], rgb[-1]]), axis=0)
    field = alpha if alpha.min() < 0.8 and alpha.std() > 0.05 else abs(rgb - base).max(2) * alpha
    # Central shape, rotational profile and orientation of contrast edges.
    y, x = np.mgrid[:32, :32] - 15.5
    gy, gx = np.gradient(field)

    def hist(a, b, weight):
        return np.histogram(a, b, weights=weight)[0]

    def unit(v):
        return v / (np.linalg.norm(v) + 1e-8)

    return np.r_[
        unit(field.reshape(8, 4, 8, 4).mean((1, 3)).ravel()),
        0.8 * unit(hist(np.hypot(x, y), 12, field)),
        0.65 * unit(hist(np.arctan2(gy, gx) % math.pi, np.linspace(0, math.pi, 13), np.hypot(gy, gx))),
        0.3 * unit((rgb * field[:, :, None]).sum((0, 1))),
    ]


def norm(s):
    return set(re.findall(r"[a-z0-9]+", s.lower()))


def local(base, name, root):
    p = (base / unquote(name)).resolve()
    return p if p.is_relative_to(root) and p.is_file() else None


def index(root, out):
    root = location(root)
    out = Path(out).resolve()
    if out.is_relative_to(root):
        raise ValueError("choose an index outside the vault")
    rows = []
    features = {}
    warnings = []
    notes=(p for d in root.iterdir() if d.is_dir() and d.name not in
           {"Assets","Catalog","Source Files","Roblox Files",".obsidian","Texture Previews"} for p in d.rglob("*.md"))
    import itertools
    for f in sorted(itertools.chain(root.glob("*.md"),notes)):
        if f.relative_to(root).parts[0] in ("Source Files", "Roblox Files", ".obsidian"):
            continue
        if not f.resolve().is_relative_to(root) or ".obsidian" in f.parts:
            continue
        # A gallery links many examples. Only individual model notes are catalog entries.
        if f.relative_to(root).as_posix() in {"KyronixStudiosVFX Library/Library.md",
                "Visual library.md","Device guide.md","Focused shots.md"}:
            continue
        s = f.read_text(encoding="utf-8-sig")
        paths = re.findall(r"\]\(<?([^)\n>]+\.rbxmx?)>?\)", s, re.I) + re.findall(
            r"\[\[([^\]|\n]+\.rbxmx?)(?:\||\])", s, re.I
        )
        if not paths:
            continue
        files = []
        for path in paths:
            if re.match(r"^[a-z]+:", path, re.I):
                continue
            file = local(f.parent, path, root) or local(root, path, root)
            if file:
                files.append(file)
            elif path:
                warnings.append(f.relative_to(root).as_posix() + " -> " + path)
        # Check linked cinematic kits but do not treat sequencer tracks as particle presets.
        if files and all(p.is_relative_to(root / "Assets" / "Cinematics") for p in files):
            continue
        files = [p for p in files if p.is_relative_to(root / "Roblox Files")]
        if not files:
            warnings.append(f.relative_to(root).as_posix())
            continue
        meta = yaml.safe_load(s.split("---", 2)[1]) if s.startswith("---") else {}
        if not isinstance(meta, dict):
            meta = {}
        pics = []
        for name in re.findall(r"!\[\[([^\]|\n]+\.(?:png|jpg|jpeg))", s, re.I):
            png = local(root, name, root) or local(f.parent, name, root)
            if not png:
                warnings.append(f.relative_to(root).as_posix() + " -> " + name)
                continue
            key = png.relative_to(root).as_posix()
            if key not in features:
                features[key] = feature(png).round(5).tolist()
            pics.append(key)
        rel = f.relative_to(root).as_posix()
        uri = str(meta.get("asset", ""))
        rows.append(
            dict(
                id=str(meta.get("vault_id") or hashlib.sha256(rel.encode()).hexdigest()[:12]),
                title=f.stem,
                note=rel,
                model=files[0].relative_to(root).as_posix(),
                settings=files[0].with_suffix(".particles.json").relative_to(root).as_posix()
                if files[0].with_suffix(".particles.json").is_file()
                else (
                    (files[0].parent / "particles.json").relative_to(root).as_posix()
                    if (files[0].parent / "particles.json").is_file()
                    else None
                ),
                models=[
                    p.relative_to(root).as_posix()
                    for p in dict.fromkeys(files)
                    if p.is_relative_to(root / "Roblox Files")
                ],
                kind=meta.get("kind", "Model"),
                movie=(files[0].parent / "preview.mp4").relative_to(root).as_posix()
                if (files[0].parent / "preview.mp4").exists()
                else None,
                category=meta.get("category", ""),
                tags=meta.get("tags", []),
                colors=meta.get("palette", []),
                previews=pics,
                texture=uri
                if meta.get("kind") == "Texture card"
                and re.fullmatch(r"rbxassetid://\d+|rbxasset://textures/particles/[\w.]+", uri)
                and "vfx/preview-unavailable" not in meta.get("tags", [])
                else None,
            )
        )
    if len({x["id"] for x in rows}) != len(rows):
        raise ValueError("duplicate vault_id in model notes")
    if not rows:
        raise ValueError("no notes with local model links")
    data = dict(root=str(root), items=rows, features=features, missing=warnings)
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open("x", encoding="utf8") as h:
        json.dump(data, h, ensure_ascii=False)
    print(len(rows), "models", len(features), "thumbnails", len(warnings), "broken links")
    return data


def search(data, text="", image=None, kind="", limit=6):
    scores = {}
    if image:
        f = feature(image)
        for name, features in data["features"].items():
            scores[name] = float(np.dot(f, features) / (np.linalg.norm(f) * np.linalg.norm(features) + 1e-8))
    words = norm(text)
    synonyms = [
        "flame fire ember inferno",
        "frost frozen ice cold",
        "lightning storm electric shock bolt",
        "tornado vortex swirl spiral",
        "gold amber orange",
        "ring circle halo",
        "slash crescent cut",
        "smoke fog mist dust",
        "hit impact blast",
        "spark sparkle glint",
        "petal flower lotus floral",
        "orb sphere bubble",
        "root vine thorn",
        "void dark black",
        "wave water splash",
        "sword blade dagger katana greatsword weapons blades swords",
        "rain shower falling barrage crownfall",
        "axe spear scythe polearm",
        "ink shadows shadow void",
        "demon demonic claw talon infernal hellwake",
        "beam focused lance discharge shot",
    ]
    related = set()
    for line in synonyms:
        if words & norm(line):
            related.update(norm(line))
    found = []
    for row in data["items"]:
        if kind.lower() not in row["kind"].lower():
            continue
        if row["id"] == text:
            return [row]
        terms = norm(row["title"])
        body = norm(
            " ".join([str(row[k]) for k in ("category", "tags", "colors", "texture", "kind", "previews")])
        )
        weight = (
            len(words & terms) + 0.46 * len((words - terms) & body) + 0.27 * len((related - words) & terms)
        ) / max(1, len(words))
        sim = max([scores.get(a, 0) for a in row["previews"]] + [0])
        if image and not row["previews"]:
            continue
        if not weight and words and not image:
            continue
        score = weight if not image else sim if not words else 0.60 * sim + 0.40 * weight
        found.append(dict(row, score=round(score, 5)))
    return sorted(found, key=lambda x: -x["score"])[:limit]


def inspect(data, code):
    """Local static layer table. Scripts contribute counts only."""
    import sys, collections

    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
    import rbxdump

    card = next((row for row in data["items"] if row["id"] == code), None)
    if card is None:
        raise ValueError("unknown vault ID")
    root = location(data["root"])
    p = local(root, card["model"], root)
    if not p or p.suffix.lower() not in (".rbxm", ".rbxmx"):
        raise ValueError("invalid local model")
    entries, _ = rbxdump.load(str(p))
    keys = "Texture MeshId TextureID Color Lifetime Speed Drag Acceleration LightEmission SpreadAngle Size Transparency Width0 Width1 CurveSize0 CurveSize1 Rotation Brightness Rate FlipbookLayout".split()
    rows = []
    for obj in entries:
        if obj["class"] not in (
            "ParticleEmitter",
            "Beam",
            "Trail",
            "MeshPart",
            "SpecialMesh",
            "PointLight",
            "Attachment",
        ):
            continue
        rows.append(
            dict(
                ref=str(obj["ref"]),
                parent=str(obj.get("parent")),
                name=obj["name"],
                kind=obj["class"],
                settings={k: obj["props"][k] for k in keys if k in obj["props"]},
                burst={
                    k: obj["attrs"][k]
                    for k in ("EmitCount", "EmitDelay", "EmitDuration")
                    if k in obj["attrs"]
                },
            )
        )
    return dict(
        id=code,
        note=card["note"],
        classes=dict(collections.Counter(i["class"] for i in entries)),
        layers=rows,
        authoredLayers=json.loads((p.parent / "particles.json").read_bytes())
        if card["kind"] == "Generated VFX" and (p.parent / "particles.json").is_file()
        else [],
    )


def emitter(data, code, ref, l):
    chosen = next(
        (q for q in inspect(data, code)["layers"] if q["ref"] == str(ref) and q["kind"] == "ParticleEmitter"),
        None,
    )
    if not chosen or l["kind"] != "particles":
        raise ValueError("choose a static particle emitter ref")
    s = chosen["settings"]
    l["texture"] = s["Texture"]
    for field in ["Speed", "Lifetime"]:
        if field in s:
            if field.lower() not in l:
                l[field.lower()] = max(s[field])
                l[field.lower() + "Min"] = min(s[field])
    if "SpreadAngle" in s:
        l.setdefault("spread", s["SpreadAngle"])
    for field in ("Acceleration", "Drag"):
        if field in s:
            l.setdefault(field.lower(), s[field])
    l.setdefault("count", max(1, min(500, int(chosen["burst"].get("EmitCount", 8)))))
    for field in ["Size", "Transparency"]:
        pts = {row[0]: row for row in s.get(field, [])}
        if 2 <= len(pts) <= 20 and min(pts) == 0 and max(pts) == 1:
            l.setdefault("sequences", {}).setdefault(field, [pts[k] for k in sorted(pts)])


def bind(spec, idx):
    selected = []
    for l in spec["layers"]:
        if "vault" not in l:
            continue
        if not idx:
            raise ValueError("provide --index for vault layers")
        hit = next((item for item in idx["items"] if item["id"] == l["vault"]), None)
        if "emitterRef" in l:
            emitter(idx, l["vault"], l["emitterRef"], l)
        else:
            if not hit or not hit.get("texture") or l["kind"] not in ("particles", "beam", "trail", "mesh"):
                raise ValueError("choose a reviewed texture card ID for this layer")
            l["texture"] = hit["texture"]
        selected.append(dict(layer=l["id"], source=hit["note"], texture=l["texture"]))
    return selected
