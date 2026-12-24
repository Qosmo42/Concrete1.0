"""Validate reusable descriptions, derive device variants and package plain local ModuleScripts."""

import json, math, re, copy, collections
from pathlib import Path
from xml.etree import ElementTree as ET
from geometry import geom
from design import sample
import vault

PROFILES = {
    "low_mobile": (0, 0.25, 0.5, 72, 18000),
    "mobile": (1, 0.55, 0.7, 110, 34000),
    "desktop": (2, 0.85, 1, 180, 68000),
    "high": (3, 1, 1, 230, 110000),
    "cinematic": (4, 1, 1, 340, 180000),
}


def require(ok, msg):
    if not ok:
        raise ValueError(msg)


def name(x):
    require(
        isinstance(x, str) and re.fullmatch("[A-Za-z][A-Za-z0-9_]{0,62}", x), "invalid identifier " + str(x)
    )


def validate(s):
    name(s["name"])
    require(s.get("version") == 2 and 0 < s["hit"] < s["duration"] <= 180, "version, duration or hit")
    require(s["layers"], "empty effect")
    ids = set()
    for m in s["meshes"]:
        name(m)
    for k, t in s["markers"].items():
        name(k)
        require(0 <= t <= s["duration"] + 0.00001, "marker outside duration")
    for anchor, keys in s.get("anchorKeys", {}).items():
        name(anchor)
        require(
            len(keys) > 1 and all(0 <= a[0] < b[0] <= s["duration"] + 0.0001 for a, b in zip(keys, keys[1:])),
            anchor + " anchor times",
        )
    for l in s["layers"]:
        i = l["id"]
        name(i)
        require(i not in ids, "duplicate " + i)
        ids.add(i)
        k = l["kind"]
        require(k in ("mesh", "particles", "beam", "trail", "screen", "light"), i + " kind")
        l.setdefault("power", 1)
        l.setdefault("rank", 0)
        require(0 <= l["rank"] <= 4 and 0 <= l["power"] <= 50, i + " power/rank")
        if k == "mesh":
            require(l.get("mesh") in s["meshes"], i + " mesh")
        require(l.get("ease", "linear") in ("linear", "out", "smooth"), i + " ease")
        require(
            l.get("material", "flat")
            in (
                "flat",
                "fire",
                "silk",
                "frost",
                "rim",
                "mist",
                "ignition",
                "inkRim",
                "blueWell",
                "foam",
                "inkWash",
                "glint",
                "powder",
                "corona",
                "undertow",
                "cutInk",
                "cutFlare",
                "cutAura",
                "wisp",
                "flareTip",
                "falloff","riftFog","riftSun","riftWire","nebula","filaments","starGas","gleam",
            ),
            i + " shader",
        )
        require(re.fullmatch("[0-9A-Fa-f]{6}", l["color"]), i + " RGB")
        if "texture" in l:
            require(
                re.fullmatch(r"rbxassetid://[1-9]\d*|rbxasset://textures/particles/[\w.]+", l["texture"]),
                i + " asset URI",
            )
        if l.get("material") == "ignition":
            require(k == "particles" and l.get("grid") == 4, i + " ignition requires a 4 x 4 burst")
        if k == "particles":
            require(
                0 <= l.get("speedMin", 0) <= l.get("speed", 5)
                and 0 < l.get("lifetimeMin", l.get("lifetime", 1)) <= l.get("lifetime", 1),
                i + " emitter range",
            )
            require(
                0 <= l.get("lightEmission", 0.85) <= 1
                and 0 <= l.get("drag", 2) <= 1000
                and len(l.get("spread", [180, 180])) == 2
                and all(0 <= a <= 360 for a in l.get("spread", [])),
                i + " burst motion",
            )
            require(
                0 < l.get("count", 8) <= 500 and l.get("lifetime", 1) > 0 and l.get("grid", 4) in (2, 4, 8),
                i + " particle settings",
            )
        if k in ("beam", "trail"):
            require(len(l.get("endpoint", [])) == 3 or l.get("target"), i + " needs endpoint or target")
        last = -1
        require(len(l["keys"]) >= 2, i + " needs 2 keys")
        for t, p, r, sz, a in l["keys"]:
            require(
                last < t <= s["duration"] + 0.00001
                and t >= 0
                and 0 <= a <= 1
                and min(sz) > 0
                and all(len(v) == 3 for v in (p, r, sz))
                and all(math.isfinite(u) for u in p + r + sz),
                i + " invalid key " + str(t),
            )
            last = t
    json.dumps(s, allow_nan=False)


def compile_spec(source, profile="desktop", idx=None, casts=3):
    s = copy.deepcopy(source)
    bindings = vault.bind(s, idx)
    validate(s)
    rank, count, detail, objects, tris = PROFILES[profile]
    if "lane" in s:
        # Use the same priority order at compile time and for distance culling.
        # Retain paired outlines and distribute debris along the full trajectory.
        from lance import prioritize

        prioritize(s["layers"])
    # Preserve a representative local burst at the hit, even on distant casts.
    bursts = [l for l in s["layers"] if l["kind"] == "particles"]
    if bursts and not any(l["rank"] == 0 for l in bursts):
        # Prefer a self-contained cue. A vault-only emitter can be unavailable.
        lead = min(bursts, key=lambda l: ("vault" in l, abs(l["keys"][0][0] - s["hit"])))
        lead["rank"] = 0
        lead["essential"] = True
    for l in s["layers"]:
        if l.get("essential"):
            l["rank"] = 0
    s["layers"] = [l for l in s["layers"] if l["rank"] <= rank]
    s["profile"] = profile
    if rank <= 1 and "arena" in s:
        # Keep the hit readable on smaller screens. Preserve key silhouettes and staged timing.
        s["layers"] = [
            l
            for l in s["layers"]
            if l.get("essential")
            or not l["id"].startswith("Mythic_")
            and not (l["mesh"] if "mesh" in l else "") in ("fxveil", "fxpebble", "fxstars", "fxash")
            and not (l["id"].startswith("orb_") and l["rank"] > 0 and s["arena"]["family"] != "storm")
        ]
    bindings = [row for row in bindings if row["layer"] in {l["id"] for l in s["layers"]}]
    require(s["layers"], "no layers for " + profile)
    used = set(l["mesh"] for l in s["layers"] if l["kind"] == "mesh")
    if s.get("world", {}).get("transition") == "burst":
        from domain_burst import reduce_geometry
        reduce_geometry(s,rank)
    shapes = s.pop("meshes")
    if rank < 2 and s.get("weapon"):
        # On small devices the existing scale animation can carry the entrance
        # and collapse. Reserve alpha blending for the core, marks and debris.
        if s["weapon"].get("motion") == "rain":
            for layer in s["layers"]:
                if layer.get("finish") in ("Steel", "Filigree", "Wrap"):
                    keys = layer["keys"]
                    for key in keys:
                        key[4] = 1
                    keys[0][3] = [0.003] * 3
                    keys[-1][3] = [0.003] * 3
        # Reduce tiny fittings without shifting weapon sockets.
        w = s["weapon"]
        if w["kind"] not in ("chain", "shield", "talisman"):
            for n in ("Steel", "Core", "Wrap"):
                if n in shapes and n + "Lite" in shapes:
                    shapes[n] = shapes[n + "Lite"]
    s["geometry"] = {}
    if rank==0 and s.get("intent",{}).get("family")=="rift_gate":
        # Preserve the fully extended contour, use a single grasp pose for distant casts.
        s["layers"]=[l for l in s["layers"] if l.get("mesh") not in ("Claw0","Hide0")]
        for layer in s["layers"]:
            if layer.get("mesh") in ("Claw1","Hide1"):
                for key in layer["keys"]:key[4]=min(1,key[3][1]*2) if key[3][1]>.02 else 0
        used={l["mesh"] for l in s["layers"] if l["kind"]=="mesh"}
    for n in sorted(used):
        m = shapes[n]
        if detail < 1 and m["shape"] != "mesh":
            m["steps"] = max(6, round(m.get("steps", 48) * detail))
        if m["shape"] in ("field", "scatter"):
            m["count"] = max(2, int(m["count"] * {0: 0.16, 1: 0.42, 2: 0.8}.get(rank, 1)))
        if rank < 2 and m["shape"] in ("eddy", "shade", "breaker"):
            m["count"] = max(2, round(m["count"] * (0.45 if rank == 0 else 0.62)))
        s["geometry"][n] = geom(m)
        if n in s.get("weapon", {}).get("parts", []):
            s["geometry"][n]["closed"] = True
    for l in s["layers"]:
        if l["kind"] == "particles":
            l["count"] = max(1, round(l.get("count", 8) * count))
    peaks = collections.Counter()
    warnings = []
    times = {k[0] for l in s["layers"] for k in l["keys"]}
    times.update(
        min(s["duration"], l["keys"][0][0] + l.get("lifetime", 1))
        for l in s["layers"]
        if l["kind"] == "particles"
    )
    for t in sorted(times | {(x + y) / 2 for x, y in zip(sorted(times), sorted(times)[1:])}):
        tally = collections.Counter()
        for l in s["layers"]:
            stop = l["keys"][0][0] + l.get("lifetime", 1) if l["kind"] == "particles" else l["keys"][-1][0]
            if not l["keys"][0][0] <= t <= stop:
                continue
            k = l["kind"]
            if k == "mesh":
                m = s["geometry"][l["mesh"]]
                tally["triangles"] += len(m["triangles"])
                if sample(l["keys"], t, l.get("ease"))[-1] < 0.99:
                    tally["transparentMeshes"] += 1
            if k == "particles" and t < l["keys"][0][0] + l.get("lifetime", 1):
                tally["particles"] += l["count"]
            tally["emitters" if k == "particles" else k] += 1
        peaks |= tally
    if len(s["layers"]) > objects:
        warnings.append("Reduce retained layers or split phases")
    if peaks["triangles"] > tris:
        warnings.append("Reduce sides / bevels / overlapping shells")
    if peaks["transparentMeshes"] > objects * 0.5:
        warnings.append("Check overdraw against bright and dark backgrounds")
    if peaks["particles"] > objects * 2:
        warnings.append("Thin secondary bursts")
    if peaks["light"] > 2:
        warnings.append("Combine nearby lights")
    if peaks["triangles"] * casts > tris * 2:
        warnings.append("Stagger concurrent casts or lower distant ranks")

    # Check whether visible detail can survive a lower rank and whether the
    # primary impulse is actually carried by sheets instead of bursts.
    def active(layer, t):
        if layer["kind"] == "particles":
            return 0 <= t - layer["keys"][0][0] < layer.get("lifetime", 1)
        k = sample(layer["keys"], t, layer.get("ease"))
        if not k:
            return False
        if layer["kind"] == "particles":
            return t < layer["keys"][0][0] + layer.get("lifetime", 1)
        return k[-1] > 0.04

    audit = {}
    for marker, time in s["markers"].items():
        rows = [l for l in s["layers"] if active(l, time)]
        shapes = collections.Counter(s["geometry"][l["mesh"]]["shape"] for l in rows if l["kind"] == "mesh")
        burst = sum(l["count"] for l in rows if l["kind"] == "particles")
        long = sum(shapes[k] for k in ("plume", "inkjet", "ribbon", "helix"))
        audit[marker] = dict(time=time, liveParticles=burst, shapes=dict(shapes), continuousSheets=long)
        if s.get("treatment") == "impact" and long >= 4 and long > shapes["scatter"] + shapes["breaker"]:
            warnings.append(f"{marker} has {long} continuous sheets. Inspect for ribbon dominance.")
    if s.get("treatment") == "impact" and not any(l["kind"] == "particles" for l in s["layers"]):
        warnings.append("Impact has lost all native bursts")
    import focused
    warnings.extend(focused.check(s))
    stats = dict(
        phaseAudit=audit,
        peakMethod="Key times and midpoints. Native particles count bursts until lifetime. Transparent bounds are conservative.",
        burstTotal=sum(l["count"] for l in s["layers"] if l["kind"] == "particles"),
        profile=profile,
        layers=len(s["layers"]),
        peak=dict(peaks),
        instances=casts,
        simultaneous={k: v * casts for k, v in peaks.items()},
        warnings=warnings,
        bindings=bindings,
    )
    return s, stats


def write(path, data):
    with path.open("x", encoding="utf8") as h:
        json.dump(
            data, h, allow_nan=False, ensure_ascii=False, indent=2 if path.name != "compiled.json" else None
        )


def package(spec, out):
    code = (Path(__file__).resolve().parents[1] / "runtime/VFXTimeline.luau").read_text(encoding="utf8")
    if spec.get("intent",{}).get("family")=="rift_gate":
        from rift_gate import portable
        spec=portable(spec)
    # Chunk the JSON so no ModuleScript needs a huge source property.
    raw = json.dumps(spec, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    parts = [raw[i : i + 31000] for i in range(0, len(raw), 31000)]
    files = {
        "VFXTimeline": code,
        "Benchmark": (Path(__file__).resolve().parents[1] / "runtime/Benchmark.luau").read_text(
            encoding="utf8"
        ),
    }
    import focused
    if focused.style(spec):
        files["Cast"]=(Path(__file__).resolve().parents[1]/"runtime/FocusedCast.luau").read_text(encoding="utf8")
    for i, p in enumerate(parts):
        sep = "="
        while "]" + sep + "]" in p:
            sep += "="
        files["Data%03d" % i] = "return [" + sep + "[" + p + "]" + sep + "]"
    files["Spec"] = (
        "local data = {}\nfor i=1,"
        + str(len(parts))
        + ' do data[i]=require(script.Parent[string.format("Data%03d",i-1)]) end\nreturn game:GetService("HttpService"):JSONDecode(table.concat(data))\n'
    )
    files["Ability"] = """local runtime=require(script.Parent.VFXTimeline)
local spec=require(script.Parent.Spec)
local function options(opts)
    local o=table.clone(opts or {})
    o.templates=o.templates or script.Parent:FindFirstChild("Templates")
    return o
end
return {
    spec=spec,
    warm=function(opts) return runtime.preload(spec,options(opts)) end,
    play=function(origin,opts) return runtime.play(spec,origin,options(opts)) end,
    bind=function(track,marker,origin,opts) return runtime.bind(spec,track,marker,origin,options(opts)) end,
    stats=runtime.stats, clear=runtime.clear,
}
"""
    folder = out / "Modules"
    folder.mkdir()
    xml = ET.Element("roblox", version="4")

    def item(root, cls, n):
        x = ET.SubElement(root, "Item", {"class": cls, "referent": "RBX" + n})
        p = ET.SubElement(x, "Properties")
        ET.SubElement(p, "string", name="Name").text = n
        return x, p

    root, _ = item(xml, "Folder", spec["name"])
    for n, src in files.items():
        (folder / (n + ".luau")).write_text(src, encoding="utf8")
        _, props = item(root, "ModuleScript", n)
        ET.SubElement(props, "ProtectedString", name="Source").text = src
    ET.ElementTree(xml).write(out / (spec["name"] + ".rbxmx"), encoding="utf-8", xml_declaration=True)
    sep = "="
    while "]" + sep + "]" in raw:
        sep += "="
    (out / (spec["name"] + ".luau")).write_text(
        'return game:GetService("HttpService"):JSONDecode([' + sep + "[" + raw + "]" + sep + "])\n",
        encoding="utf8",
    )
