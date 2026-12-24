"""A directed, opt-in particle shot. Read only JSON from the paired vault."""

import colorsys
import json
import re
from vault import location
from compiler import validate, require


def install(sub):
    p = sub("shot", True, True)
    p.add_argument("--caster", choices=["hand", "summon"], default="hand")
    p.add_argument(
        "--accent", default="ff0719", help="Six-digit RGB accent, e.g. 00bcff"
    )
    p.add_argument(
        "--spread",
        type=float,
        default=4,
        help="Launch cone setting in degrees (0 to 10)",
    )
    p.add_argument("--name", default="FocusedShot")
    return p


def style(spec):
    if spec.get("shot", {}).get("type") == "focused":
        return spec["shot"]["caster"]
    if (
        spec.get("name") == "Hellwake"
        and {"Palm", "Bore", "Pact"} <= spec.get("anchorKeys", {}).keys()
        and {"Gauntlet", "Talons", "Heart", "Lance0"}
        <= {l["id"] for l in spec["layers"]}
    ):
        return "summon"


def draft(a):
    root = location(a.vault)
    path = (
        root / "Roblox Files/KyronixStudiosVFX Originals/Hellwake/source.json"
    ).resolve()
    require(
        path.is_relative_to(root) and path.is_file(), "Missing paired Hellwake design"
    )
    s = json.loads(path.read_bytes())
    require(style(s) == "summon", "Check the paired Hellwake design")
    require(0 <= a.spread <= 10, "Use 0 to 10 degrees for a focused shot")
    c = a.accent.lstrip("#").lower()
    require(re.fullmatch("[0-9a-f]{6}", c), "Use a six-digit accent")
    h, sat, val = colorsys.rgb_to_hsv(*(b / 255 for b in bytes.fromhex(c)))
    require(val >= 0.35, "Keep the accent bright enough to separate it from shadow")
    s.update(
        name=a.name,
        shot=dict(type="focused", caster=a.caster, accent=c, spread=a.spread),
    )
    s["intent"] = dict(
        family="focused shot",
        description=a.caster + " charge, compression, aimed discharge and impact",
    )
    if a.caster == "hand":
        s["layers"] = [
            l
            for l in s["layers"]
            if l["id"] not in {"Gauntlet", "Talons", "BloodEdges", "Fissures"}
            and not l["id"].startswith(("Pact", "SummonAsh", "RecallAsh"))
        ]
        del s["anchorKeys"]["Pact"]
        for k in s["anchorKeys"]["Palm"]:
            k[1][0] -= 3.1
            k[1][1] = max(2.2, k[1][1])
        for k in s["anchorKeys"]["Bore"]:
            k[1][0] -= 3.1
        s["meshes"] = {
            k: v
            for k, v in s["meshes"].items()
            if any(l.get("mesh") == k for l in s["layers"])
        }
    for l in s["layers"]:
        if l["id"].startswith("Jet"):
            l["spread"] = [a.spread] * 2
        if c != "ff0719" and l["color"] not in {"fff2df", "04010a", "17000f", "2e1b29"}:
            _, _, v = colorsys.rgb_to_hsv(*(x / 255 for x in bytes.fromhex(l["color"])))
            tint = 0.54 if l["id"] == "BloodEdges" else 1
            l["color"] = bytes(
                round(b * 255) for b in colorsys.hsv_to_rgb(h, sat * tint, val * v)
            ).hex()
    validate(s)
    out = a.out.resolve()
    require(not out.is_relative_to(root), "Write drafts outside the vault")
    out.mkdir(parents=True, exist_ok=False)
    (out / "source.json").write_text(json.dumps(s, indent=1), encoding="utf8")
    print(out / "source.json")


def check(spec):
    mode = style(spec)
    if not mode:
        return []
    m = spec["markers"]
    rows = {l["id"]: l for l in spec["layers"]}
    warnings = []
    if (
        mode not in ("hand", "summon")
        or not {"Palm", "Bore"} <= spec.get("anchorKeys", {}).keys()
    ):
        warnings.append("Check caster mode and palm / bore anchors")
    if not (
        0
        < m.get("Aim", -1)
        < m.get("Crush", -1)
        < spec["hit"]
        < m.get("Contact", -1)
        < m.get("Cutoff", -1)
        < spec["duration"]
    ):
        warnings.append("Separate aim, compression, launch, contact and cutoff")
    if abs(spec["hit"] - 1.68) > 0.001 or abs(spec["duration"] - 4.65) > 0.001:
        warnings.append("Retimed shot requires a matching Cast pose track")
    if mode == "summon" and not {"Gauntlet", "Talons", "Fissures"} <= rows.keys():
        warnings.append("Summon silhouette lost at this rank")
    jets = [
        l for k, l in rows.items() if k.startswith("Jet") and l["kind"] == "particles"
    ]
    if not jets or any(
        max(l.get("spread", [180])) > 10 or l.get("anchor") != "Bore" for l in jets
    ):
        warnings.append("Keep launch particles on the bore within 10 degrees")
    if not {"Lance0", "Lance1", "Lance6", "Sunder2", "Heart"} <= rows.keys():
        warnings.append("Preserve core, accent, shadow, charge and impact")
    if any(
        k.startswith("Lance")
        and (l.get("anchor") != "Bore" or max(max(p[3][1:]) for p in l["keys"]) > 2)
        for k, l in rows.items()
    ):
        warnings.append("Check jet width and release lock")
    return warnings
