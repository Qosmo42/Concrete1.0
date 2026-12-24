"""One place for the toolkit's folders. Nothing is written inside the skill folder: every data and output folder lives
under a work folder (R6_WORK, default the current directory), and each one has its own env var override.

    STUDIO_DUMP    R6_STUDIO_DUMP    your exported KeyframeSequences (ref/library.py, studio/export_keyframes.lua)
    MIXAMO_REF     MIXAMO_REF        your sampled Mixamo clips as JSON (ref/mixamo.py)
    EXPORTS        R6_EXPORTS        gen/export_bl.py clip JSONs for drive_rig, one folder per move
    RIG_DRIVEN     R6_RIG_DRIVEN     .rbxanim bakes from blender/bake.py
    STUDIO_IMPORT  R6_STUDIO_IMPORT  clip JSON served to Studio (blender/serve.py)
    RIG_BLEND      R6_RIG_BLEND      your working copy of the R6 control rig (never the original)
    BLENDER        R6_BLENDER        the Blender executable for background jobs (default: `blender` on PATH)
    OUT            R6_OUT            review images, graphs, previews

    python paths.py          # print what every name resolves to here
"""
import os
import shutil

TOOLKIT = os.path.dirname(os.path.abspath(__file__))
WORK = os.path.abspath(os.environ.get("R6_WORK") or os.getcwd())


def _dir(env, name):
    return os.path.abspath(os.environ.get(env) or os.path.join(WORK, name))


STUDIO_DUMP = _dir("R6_STUDIO_DUMP", "studio_dump")
MIXAMO_REF = _dir("MIXAMO_REF", "mixamo_ref")
EXPORTS = _dir("R6_EXPORTS", "exports")
RIG_DRIVEN = _dir("R6_RIG_DRIVEN", "rig_driven")
STUDIO_IMPORT = _dir("R6_STUDIO_IMPORT", "studio_import")
OUT = _dir("R6_OUT", "out")
RIG_BLEND = os.path.abspath(os.environ.get("R6_RIG_BLEND") or os.path.join(WORK, "R6_Combat_Rig.blend"))
BLENDER = os.environ.get("R6_BLENDER") or shutil.which("blender") or "blender"


def out(*parts):
    """A path under OUT; its parent folder is created."""
    p = os.path.join(OUT, *parts)
    os.makedirs(os.path.dirname(p) or OUT, exist_ok=True)
    return p


NAMES = ("WORK", "STUDIO_DUMP", "MIXAMO_REF", "EXPORTS", "RIG_DRIVEN", "STUDIO_IMPORT", "RIG_BLEND", "BLENDER", "OUT")

if __name__ == "__main__":
    for n in NAMES:
        p = globals()[n]
        print(f"{n:14s} {'ok  ' if os.path.exists(p) else 'missing'} {p}")
