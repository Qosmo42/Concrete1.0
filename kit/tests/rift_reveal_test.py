"""Check both openings at 60 Hz and the actual subframe boundaries."""

from pathlib import Path
import json
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "production"))
from compiler import compile_spec, PROFILES
from design import sample


def check(s):
    layers = {layer["id"]: layer for layer in s["layers"]}
    assert s["fixedView"] and s["world"]["hideFloor"]
    for prefix in ("Gate1_", "Gate2_"):
        markers = s["markers"]
        opened = markers[prefix + "open"]
        reveal = markers[prefix + "reveal"]
        assert opened < reveal < markers[prefix + "shut"]
        for name in ["Circle", "Rays", "LightLeak"]:
            if prefix + name not in layers:
                assert name != "Circle"
                continue
            keys = layers[prefix + name]["keys"]
            assert all(
                (sample(keys, t) or [0])[-1] == 0
                for t in [i / 60 for i in range(int(reveal * 60) + 1)]
                + [opened, reveal]
            )
            assert sample(keys, opened + 0.14)[-1] > 0.95
            assert (sample(keys, markers[prefix + "release"]) or [0])[-1] == 0


if __name__ == "__main__":
    s = json.loads(Path(sys.argv[1]).read_bytes())
    check(s)
    reports = {}
    for profile in PROFILES:
        spec, audit = compile_spec(s, profile)
        check(spec)
        reports[profile] = audit
        print(profile, audit["warnings"])
    if len(sys.argv) > 2:
        Path(sys.argv[2]).write_text(json.dumps(reports, indent=2), encoding="utf8")
