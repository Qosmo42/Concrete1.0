"""Export a generator module's clips as Blender-space part deltas for blender/drive_rig.py.
D (3x4) per part per frame, with  InternalArmature bone.matrix = D @ bone.matrix_local.  rbx = C @ blender.

    python export_bl.py <module> <out.json> [--suffix _v5] [--clips A,B]
    python export_bl.py history.kflow6 <out.json>     # a superseded module (gen/history/README.md)

Modules expose either CLIPS {name: (keys, lag)} (one clip per move) or a flow chain:
CHAIN, LAG, CUTS {name: (a, b)}, chain_frames()  -> each cut is a clip and the whole chain is exported as _Preview_<module>.
"""
import argparse
import importlib
import json
import sys

import numpy as np

import m1

C = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]])
REST = {"Torso": (0, 0, 3), "Head": (0, 0, 4.5), "Right Arm": (1.5, 0, 3), "Left Arm": (-1.5, 0, 3),
        "Right Leg": (0.5, 0, 1), "Left Leg": (-0.5, 0, 1)}


def conv(frames):
    out = []
    for P in frames:
        d = {}
        for p, (c, R) in P.items():
            Rb = C.T @ R @ C
            t = C.T @ c - Rb @ np.array(REST[p])
            d[p] = np.round(np.hstack([Rb, t[:, None]]), 5).tolist()
        out.append(d)
    return out


def clip_frames(mod, name):
    m1._PCH.clear()
    with m1.using(mod):                 # the module's own M1_FLAGS, whatever else this process imported
        if hasattr(mod, "frames"):      # module post-processes m1.build (e.g. slam1: left hand IK onto the weapon haft)
            return mod.frames(name)
        keys, lag = mod.CLIPS[name]
        return m1.build(keys, lag)


def export(modname, suffix="", clips=None):
    mod = importlib.import_module(modname)
    out = {}
    if hasattr(mod, "CLIPS"):
        for nm in clips or mod.CLIPS:
            out[nm + suffix] = conv(clip_frames(mod, nm))
    if hasattr(mod, "CUTS") and hasattr(mod, "chain_frames"):
        with m1.using(mod):
            fr = mod.chain_frames()
        for nm, (a, b) in mod.CUTS.items():
            if not clips or nm in clips:
                out[nm + suffix] = conv(fr[a:b + 1])
        out[f"_Preview_{modname.rsplit('.', 1)[-1]}{suffix}"] = conv(fr)   # history.kflow6 -> _Preview_kflow6
    return out


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("module")
    ap.add_argument("out")
    ap.add_argument("--suffix", default="")
    ap.add_argument("--clips", default="")
    a = ap.parse_args()
    data = export(a.module, a.suffix, [c for c in a.clips.split(",") if c] or None)
    json.dump(data, open(a.out, "w"), separators=(",", ":"))
    print({k: len(v) for k, v in data.items()}, file=sys.stderr)
