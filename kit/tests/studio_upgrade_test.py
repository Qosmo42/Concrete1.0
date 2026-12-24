"""Regression suite. Pass --vault to check installed sources and film studies."""

from pathlib import Path
import sys, tempfile, json, argparse, collections
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "production"))
import direction, compiler, arsenal, design, components, vault


def draft(text, **fields):
    args = dict(
        direction=None,
        video=None,
        image=[],
        text=text,
        seed=17,
        style="auto",
        tier=None,
        family=None,
        density=1,
        scale=None,
        hit=None,
        duration=None,
        card=None,
    )
    args.update(fields)
    with tempfile.TemporaryDirectory() as work:
        s = direction.compose(SimpleNamespace(**args), Path(work), lambda p: json.loads(Path(p).read_bytes()))
    return s


def signature(text):
    s = compiler.compile_spec(draft(text), "high")[0]
    return [s[k] for k in ("layers", "markers", "geometry", "anchorKeys")]


def run(root):
    for a, b in [
        ("horizontal crimson slash from left to right", "vertical crimson slash from above"),
        ("green toxic gas creeping around ankles", "green healing pulse rising from both hands"),
        (
            "massive blue lightning dragon diving through the enemy",
            "massive blue lightning cage closing around caster",
        ),
        ("shadow vortex around the right hand", "shadow puddle swallowing target"),
        (
            "one black sword hovering above the hand",
            "twelve black sword projectiles raining down from the sky",
        ),
    ]:
        assert signature(a) != signature(b), a
    for a, b in [("water slash", "slash of water"), ("fire tornado", "tornado of fire")]:
        assert signature(a) == signature(b)
    for k in arsenal.KINDS:
        for m in ("display", "rain", "hold", "hover", "throw", "orbit", "return"):
            s = draft(k, weapon=k, motion=m, count=1)
            for prof in ("low_mobile", "high"):
                compiler.compile_spec(s, prof)
    s = draft("Twelve demonic greatswords raining down from the sky")
    assert len(s["contacts"]) == 12 and len(set(tuple(q["localPoint"]) for q in s["contacts"].values())) == 12
    for profile in compiler.PROFILES:
        obj, r = compiler.compile_spec(s, profile)
        for n, site in s["contacts"].items():
            layers = [l for l in obj["layers"] if l.get("anchor") == n]
            assert any(l["id"].startswith("Warning") for l in layers)
            t = s["markers"][site["marker"]]
            assert any(l["kind"] == "particles" and abs(l["keys"][0][0] - t) < 0.0001 for l in layers)
            k = design.sample(next(l for l in layers if l.get("finish") == "Steel")["keys"], t)
            assert abs(k[1][1]) < 0.001
    print("Prompt contrasts, paraphrases, 70 prop/motion combinations and all 60 landings passed")
    if root:
        root = vault.location(root)
        idx = json.loads(Path(args.index).read_bytes()) if args.index else None
        stats = collections.Counter()
        for src in (root / "Roblox Files/KyronixStudiosVFX Originals").glob("*/source.json"):
            s = json.loads(src.read_bytes())
            assert (src.parent / "preview.mp4").is_file(), src
            for profile in compiler.PROFILES:
                spec, r = compiler.compile_spec(s, profile, idx)
                if any(l["kind"] == "particles" for l in s["layers"]):
                    assert r["burstTotal"] > 0, src
                stats["builds"] += 1
                stats["cautions"] += int(bool(r["warnings"]))
        print(dict(stats))
        assert components.check(root)["status"] == "paired"
        assert components.find(root, "greatsword")
        print("Vault checks passed")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--vault")
    parser.add_argument("--index")
    args = parser.parse_args()
    run(args.vault)
