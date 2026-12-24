"""Search and import only JSON authored layers from the paired library."""

import json, re, copy
from vault import location, norm

RELEASE = "4.0.1"


def collection(root):
    root = location(root)
    for path in (root / "Roblox Files" / "KyronixStudiosVFX Originals").glob(
        "*/source.json"
    ):
        if not path.resolve().is_relative_to(root):
            continue
        s = json.loads(path.read_bytes())
        for l in s["layers"]:
            shape = s["meshes"].get(l.get("mesh"), {}).get("shape", l["kind"])
            role = l.get("finish") or l.get("material") or shape
            t = l["keys"][0][0]
            phase = (
                "charge"
                if t < s["hit"] - 0.3
                else "impact"
                if t < s["hit"] + 0.2
                else "residue"
            )
            # Later gates have their own impact times and must remain searchable.
            terms = ""
            if s.get("shot") or path.parent.name == "Hellwake":
                ident = l["id"]
                terms = "focused shot"
                if ident in ("Gauntlet", "Talons", "Fissures", "BloodEdges"):
                    terms += " demon demonic hand claw summon talons"
                elif ident.startswith(("Jet", "Lance", "Needle", "Packet", "Radiance")):
                    terms += " particle particles beam jet discharge tight blast"
                    phase = "release"
                elif ident.startswith(("Sunder", "Scorch", "Shock", "Spall")):
                    terms += " contact strike blast"
                    phase = "impact"
                elif ident.startswith("Pact"):
                    terms += " floor seal summoning circle"
                elif ident.startswith(("Heart", "Capture", "Sight")):
                    terms += " palm charge compression"
            gate = re.match(r"(Gate[0-9]+_)(.*)", l["id"])
            if gate and gate[1] + "open" in s["markers"]:
                dt = t - s["markers"][gate[1] + "open"]
                phase = "charge" if dt < -0.3 else "impact" if dt < 0.2 else "residue"
            if s.get("world", {}).get("transition") == "burst":
                if l.get("world"):
                    terms = "galaxy environment surrounding world starfield"
                elif l["id"].endswith(
                    (
                        "NebulaFront",
                        "RedWake",
                        "CinderRush",
                        "StarRush",
                        "Implosion",
                        "Rupture",
                        "Flare",
                    )
                ):
                    terms = "portal burst engulf galaxy shockwave"
                    if l["id"].endswith("Rush"):
                        terms += " sparks particles"
            yield dict(
                title=path.parent.name,
                layer=l["id"],
                shape=shape,
                role=role,
                keywords=terms,
                phase=phase,
                kind=l["kind"],
                anchor=l.get("anchor", "Origin"),
                start=t,
                end=l["keys"][-1][0],
                rank=l.get("rank", 0),
                count=l.get("count"),
                texture=l.get("texture"),
                source=path.relative_to(root).as_posix(),
            )


def find(root, text, limit=8):
    terms = norm(text)

    def score(row):
        names = re.sub(r"([a-z])([A-Z])", r"\1 \2", row["layer"])
        return len(
            terms
            & norm(
                " ".join(
                    [names, row.get("keywords", "")]
                    + [
                        row[x]
                        for x in ["title", "anchor", "phase", "shape", "role", "kind"]
                    ]
                )
            )
        )

    from library_index import layers
    import heapq

    ranked = ((score(row), row) for row in layers(root))
    return [
        row for value, row in heapq.nlargest(limit, ranked, key=lambda p: p[0]) if value
    ]


def mix(root, s, requests):
    root = location(root)
    for i, r in enumerate(requests):
        src = (
            root
            / "Roblox Files"
            / "KyronixStudiosVFX Originals"
            / r["title"]
            / "source.json"
        ).resolve()
        if not src.is_relative_to(
            root / "Roblox Files" / "KyronixStudiosVFX Originals"
        ):
            raise ValueError("component outside vault")
        old = json.loads(src.read_bytes())
        row = next((l for l in old["layers"] if l["id"] == r["layer"]), None)
        if not row:
            raise ValueError("unknown layer " + r["layer"])
        row = copy.deepcopy(row)
        prefix = "Import" + str(i)
        row["id"] = prefix
        if row["kind"] == "mesh":
            s["meshes"][prefix] = old["meshes"][row["mesh"]]
            row["mesh"] = prefix
        start = row["keys"][0][0]
        ratio = r.get("stretch", 1)
        row["anchor"] = r.get("anchor", "Origin")
        for k in row["keys"]:
            k[0] = round(r.get("time", start) + (k[0] - start) * ratio, 5)
            k[1] = [
                a * r.get("scale", 1) + b
                for a, b in zip(k[1], r.get("offset", [0, 0, 0]))
            ]
            k[3] = [a * r.get("scale", 1) for a in k[3]]
        if "color" in r:
            row["color"] = r["color"]
        if row.get("target"):
            row["target"] = r.get("target", row["target"])
        s["layers"].append(row)
    s["components"] = requests


def check(root):
    root = location(root)
    info = root / "KyronixStudiosVFX Studio" / "release.json"
    if not info.exists():
        return dict(status="legacy", expected=RELEASE)
    data = json.loads(info.read_bytes())
    missing = [f for f in data["files"] if not (root / f).is_file()]
    return dict(
        status="paired" if data["version"] == RELEASE and not missing else "mismatch",
        installed=data["version"],
        expected=RELEASE,
        missing=missing,
    )
