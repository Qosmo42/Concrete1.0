"""Carry a reference's poses into the pose model: the near 1:1 part of reference matching.

    import carry, dash2, ref_graph
    fr = carry.frames('evade/Run')                      # 60 fps frames of a clip in your library (library.py build first)
    keys = carry.keys(fr, [(4, 10), (7, 13), (11, 17)])  # (reference frame, our frame) -> [(our frame, key)]
    keys = [(0, dash2.Z)] + keys + [(33, dash2.Z)]       # house timing around the carried poses
    ours = dash2.build(keys, planted)                   # planted(f): 1 = feet on the floor, 0 = carried
    ref_graph.rms(ours, fr, warp, chans, window)        # torso <= ~2 deg, limb swings <= ~10 deg over the carried window

Every key starts as a reference frame converted into the limb model (torso yaw/pitch/roll + offset, head yaw/pitch, each
limb [swing, abduction, detach x, y, z] in torso space; `dash2.pose()` is its exact inverse). Change a key only where a U
rule, an R6 limit or the game needs it, and name each change on the graph (U25). Limb twist is dropped: R6 can't show it.
Studio references only: from video, take timing and block the poses by eye (U26).
"""
import os
import sys

import numpy as np
from scipy.spatial.transform import Rotation as Rot

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "gen")]
from dash2 import LIMB  # noqa: E402  (the limb model's sockets and rest offsets)


def frames(clip_id, dump_dir=None, fps=60):
    """60 fps generator-axes frames of a clip in your reference library ('<set>/<clip>', as `library.py find` lists it)"""
    import library
    import paths
    e = next((x for x in library.load() if x["id"] == clip_id), None)
    if e is None:
        raise KeyError(f"{clip_id!r} is not in the reference library (python library.py find <words>)")
    return library.frames(e, dump_dir or paths.STUDIO_DUMP, fps)


def from_frame(Pf):
    """one reference frame -> a pose key for dash2.build (limb twist dropped)"""
    T, RT = Pf["Torso"]
    y, x, z = Rot.from_matrix(RT).as_euler("YXZ", degrees=True)
    k = {"T": [y, -x, z, T[0], T[1] - 3, T[2]]}
    hy, hp, _ = Rot.from_matrix(RT.T @ Pf["Head"][1]).as_euler("YXZ", degrees=True)
    k["H"] = [hy, hp]
    for g, (nm, s, J, c0) in LIMB.items():
        c, R = Pf[nm]
        sw, zz, _tw = Rot.from_matrix(RT.T @ R).as_euler("XZY", degrees=True)
        Rm = RT @ Rot.from_euler("XZ", [sw, zz], degrees=True).as_matrix()
        off = RT.T @ (c - T - Rm @ c0) - J
        k[g] = [sw, s * zz, s * off[0], off[1], off[2]]
    return k


def keys(fr, pairs):
    """[(our frame, key)] for (reference frame, our frame) pairs: the carried poses, ready for house timing around them"""
    return [(ours, from_frame(fr[ref])) for ref, ours in pairs]


def blend(a, b, w):
    """a key between two keys (0 = a, 1 = b): anticipation, landings and settles around the carried poses"""
    return {g: list((1 - w) * np.array(a[g], float) + w * np.array(b[g], float)) for g in a}
