"""Exercise visual dependencies and failure cases without launching Studio."""

from pathlib import Path
import sys, json
from copy import deepcopy

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "production"))
sys.path.insert(0,str(Path(__file__).resolve().parent))
import domain_sky
from compiler import compile_spec, validate, PROFILES
from rift_reveal_test import check as check_reveal
from design import sample


def check_events(s):
    world = s["world"]
    assert world["transition"] == "burst" and len(world["skyIntervals"]) == 2
    layers = {l["id"]: l for l in s["layers"]}
    check_reveal(s)
    for i, (floor, sky) in enumerate(zip(world["intervals"], world["skyIntervals"]), 1):
        p = f"Gate{i}_"
        t = s["markers"][p + "open"]
        assert (
            floor[0]
            < floor[1]
            <= t
            < sky[0]
            < sky[1]
            == s["markers"][p + "engulf"]
            < sky[2]
        )
        assert floor[2:] == sky[2:]
        for name in ("WorldNight", "WorldNebula", "WorldEmbers"):
            keys = layers[name]["keys"]
            assert [k[0] for k in keys[4 * i - 4 : 4 * i]] == sky
            assert (
                sample(keys, t + 0.1)[-1] == 0
                if i > 1
                else sample(keys, t + 0.1) is None
            )
        center = layers[p + "Circle"]["keys"][0][1]
        for name in ("RedWake", "StarRush", "NebulaFront", "CinderRush"):
            if (
                name in ("NebulaFront", "CinderRush")
                and s.get("profile") == "low_mobile"
            ):
                continue
            l = layers[p + name]
            assert not l.get("world") and all(k[1] == center for k in l["keys"])
            assert l["keys"][0][4] == l["keys"][-1][4] == 0
            assert sample(l["keys"], t + 0.1)[-1] > 0.5
            radii = [k[3][0] for k in l["keys"]]
            assert radii == sorted(radii) and radii[-1] > 30
        assert layers[p + "Implosion"]["keys"][0][0] < t
        assert (
            layers[p + "CinderRush"]["keys"][-1][0] > sky[1]
            if p + "CinderRush" in layers
            else True
        )


def generic():
    s = dict(
        name="Cloud",version=2,
        seed=2,
        duration=3,
        hit=1,
        markers={"Impact": 1},
        meshes={},
        layers=[],
    )
    base = dict(intervals=[[0.8, 1.1, 2, 2.8]])
    old = deepcopy(s)
    domain_sky.install(old, dict(world=base))
    assert not any("Rush" in l["id"] for l in old["layers"])
    assert old["world"] == base
    config = dict(
        **base,
        transition="burst",
        burst=dict(
            events=[dict(marker="Impact", center=[1, 2, 3])],
            colors={"StarRush": "00bbff"},
            scale=0.5,
        ),
    )
    snapshot = deepcopy(config)
    domain_sky.install(s, dict(world=config))
    validate(s)
    assert config == snapshot and "Veil" in s["meshes"]
    rays = next(l for l in s["layers"] if l["id"] == "Burst1_StarRush")
    assert rays["color"] == "00bbff" and rays["keys"][-1][3][0] == 38
    for invalid in [
        dict(events=[]),
        dict(scale=0),
        dict(events=[dict(marker="Missing", center=[1, 2, 3])]),
        dict(events=[dict(marker="Impact", center=[1, 2])]),
    ]:
        try:
            domain_sky.install(
                dict(
                    duration=3,
                    hit=1,
                    seed=2,
                    markers={"Impact": 1},
                    meshes={},
                    layers=[],
                ),
                dict(world={**config, "burst": invalid}),
            )
        except ValueError:
            continue
        raise AssertionError(invalid)


if __name__ == "__main__":
    generic()
    s = json.loads(Path(sys.argv[1]).read_bytes())
    check_events(s)
    for profile in PROFILES:
        spec, report = compile_spec(s, profile)
        check_events(spec)
        assert not report["warnings"], (profile, report["warnings"])
        print(profile, report["peak"]["triangles"], "peak triangles, both gates passed")
