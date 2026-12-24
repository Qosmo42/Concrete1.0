"""Guard the shot order and source placement separately from whole-clip brightness."""

from pathlib import Path
import sys

kit = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(kit / "production"))
import design, lance, compiler


def states(spec, group, t):
    return [
        v
        for l in spec["layers"]
        if l["id"].startswith(group) and (v := design.sample(l["keys"], t, l.get("ease"))) and v[4] > 0.03
    ]


s = lance.make()
compiler.validate(s)
assert not states(s, "Pressure", 3.74) and not states(s, "Guide", 3.74)
assert any(l["kind"] == "particles" and l["keys"][0][0] < 1 for l in s["layers"])
assert any(
    l["kind"] == "particles" and l["color"] == "020425" and l["keys"][-1][0] > 4 for l in s["layers"]
)
assert states(s, "Guide", 0.44) and not states(s, "Charge", 0.44)
assert states(s, "Ignite", 0.64) and states(s, "Contact", 0.65)
assert not states(s, "Pressure", 2.16)
assert states(s, "Stamp", 2.29) and not states(s, "Stamp", 2.41)
assert states(s, "Print", 2.31) and not states(s, "Print", 2.43)
assert states(s, "Gate", 2.46) and not states(s, "Gate", 3.01)
assert states(s, "Billow", 3.1) and states(s, "Afterlight", 3.74)
assert max(k[3][2] for k in states(s, "Pressure", 2.31)) < 30
assert max(k[3][2] for k in states(s, "Pressure", 2.47)) > 60
from phases import sample_plan, surface_detail
import numpy as np

base = np.zeros((360, 480, 3), dtype=np.uint8)
spot = base.copy()
spot[160:170, 220:230] = 250


def halo(im):
    return surface_detail(im, base, [0, 0, 1, 1], [])["haloLift"]


assert halo(base) is None and halo(spot) == 0
spot[156:174, 216:234, 2] = 102
spot[160:170, 220:230] = 250
assert halo(spot) == 102

plan = sample_plan(6.4, 1.47)
assert plan["charge"] < plan["hold"] < plan["flash"] == 1.47 < plan["shot"] < plan["wake"] < 6.4
assert states(s, "Hatch", 2.31) and not states(s, "Hatch", 2.55)
assert states(s, "Pressure", 2.45) and states(s, "Crest", 3.02) and states(s, "Wound", 4.28)
assert not states(s, "Crest", 4.20) and not states(s, "Wound", 5.1)
assert len(set(layer["keys"][0][0] for layer in s["layers"] if layer["id"].startswith("Crest"))) == 5
assert max(k[3][0] for k in states(s, "Charge", 2.21)) > 0.89 * max(
    k[3][0] for k in states(s, "Charge", 1.46)
)
for tier in ("standard", "arena", "mythic"):
    for profile in compiler.PROFILES:
        spec, stats = compiler.compile_spec(lance.make(span=78, width=19, tier=tier), profile)
        assert (
            states(spec, "Ignite", 0.65) and states(spec, "Charge", 1.36) and states(spec, "Charge", 2.21)
        )
        assert any(k[3][2] > 77 for k in states(spec, "Pressure", 2.47))
        assert states(spec, "Crest", 3.04) and states(spec, "Wound", 4.35)
        assert stats["peak"]["triangles"] > 0
        assert stats["peak"]["particles"] > 0

        def masks(group):
            return {l.get("material") for l in spec["layers"] if l["id"].startswith(group)}

        assert {"cutInk", "undertow", "corona"} <= masks("Charge")
        if tier != "standard" and profile in ("high", "cinematic"):
            assert {"inkRim", "blueWell", "foam"} <= masks("Undercurrent")
        assert not stats["warnings"], stats["warnings"]
        assert {"cutInk", "cutFlare"} <= masks("Rebound")
        assert {"cutInk", "cutFlare"} <= masks("Palm")
        assert states(spec, "Iris", 0.86) and states(spec, "Palm", 2.12)
        for layer in spec["layers"]:
            if layer["id"].startswith(("Palm", "Iris", "Flick", "Focus")):
                assert layer["anchor"] == "CastHand"
            if layer["id"].startswith("Rebound"):
                geom = spec["geometry"][layer["mesh"]]
                assert geom["shape"] == "orbitCut"
                xyz = np.asarray(geom["vertices"])
                assert xyz[:, 0].min() < -0.76 and xyz[:, 0].max() > 0.76
                assert xyz[:, 1].max() > 0.88 and np.ptp(xyz[:, 2]) > 0.16
                assert np.ptp([k[2][2] for k in layer["keys"]]) > 60
                assert min(k[1][1] for k in layer["keys"]) > 2
                assert layer.get("anchor") != "CastHand"
            if layer["id"].startswith("Flick"):
                assert spec["geometry"][layer["mesh"]]["size"][0] < 0.2
        assert spec["anchorKeys"]["CastHand"][2][1][1] > 3
        assert "glint" in masks("Burst") and "powder" in masks("Billow")
        assert all(
            l["kind"] == "particles" and l["lightEmission"] == 0
            for l in spec["layers"]
            if l["id"].startswith("Billow")
        )
        assert not any(m["shape"] in ("dustbank", "scythe") for m in spec["geometry"].values())
        assert any(
            l["kind"] == "particles" and l["keys"][0][0] < 3.74 < l["keys"][-1][0] for l in spec["layers"]
        )
        assert all(m["shape"] not in {"inkjet", "plume", "ribbon"} for m in spec["geometry"].values())
        assert spec["geometry"]["etch0"]["shape"] == "warning"
        assert abs(spec["geometry"]["etch0"]["size"][0] * states(spec, "Guide", 0.45)[0][3][0] - 19) < 2
        print(tier, profile, len(spec["layers"]), stats["peak"]["triangles"], stats["warnings"])
import tempfile, soft
from PIL import Image

with tempfile.TemporaryDirectory() as tmp:
    soft.bake(Path(tmp), spec)
    for m in ["cutInk", "cutFlare"]:
        with Image.open(Path(tmp) / (m + ".png")) as im:
            a = np.asarray(im.getchannel("A"))
            assert a.min() == 0 and a.max() == 255
            # Only the white leading accent fades at its angular endpoints.
            assert np.mean((a > 0) & (a < 255)) <= (0 if m == "cutInk" else 0.02)
    with Image.open(Path(tmp) / "cutAura.png") as im:
        assert len(np.unique(np.asarray(im.getchannel("A")))) > 32
short = design.remap(lance.make(), 1.0, 2.0)
compiler.validate(short)
assert short["anchorKeys"]["CastHand"][-1][0] < 2
if len(sys.argv) > 1:
    import phases

    name, study = phases.match(sys.argv[1])
    assert name == "rift-lance" and study["window"] == [0, 5.15]
    assert study["phases"]["hold"] < study["hit"] < study["phases"]["flash"]
print("Rift Lance timing, geometry, rank and range checks passed")
