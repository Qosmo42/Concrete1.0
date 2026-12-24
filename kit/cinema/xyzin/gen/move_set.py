"""Movement + hits set for the greatsword character, sword on the back (2026-10-05, BRIEF_movement.md): R6 counterparts of
the user's MixamoRef movement clips, each in the stance of the personality it fits (U31). Exports like gs_set: rig keys,
world copies of the moves that travel, weapon preview tracks, meta (+ game numbers) and TravelCurves_move.lua.

    python gen/move_set.py <out_dir>        (self-check first, then move_rig/world/weapons/meta/follow.json + TravelCurves_move.lua)

Root offsets: persona stances hold the torso off the HumanoidRootPart, so each travelling clip's root curve gets
(o_start, o_end) = the torso's (x, z) off the root in the pose it starts / ends on (START / END); the self-check asserts the
root-relative first and last frames ARE those poses (a 0.1-0.26 pop at every blend otherwise).
"""
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # m1 build flags for this module's clips (what its imports used to leave set; see m1.FLAG_NAMES)
import importlib
import json
import os
import sys

import numpy as np

import gsword as G
import gs_set as GS

MODULES = ['mv_sprint_sheathed', 'mv_walk_laidback', 'mv_turnright_laidback', 'mv_draw_laidback', 'mv_walk_arrogant',
           'mv_runback_arrogant', 'mv_turnleft_arrogant', 'mv_hitleft_arrogant', 'mv_sneak_disciplined',
           'mv_idletosprint_disciplined', 'mv_hit_disciplined', 'mv_draw_disciplined']
MOD = {m: importlib.import_module(m) for m in MODULES}
OPTIONAL = {'GS_WalkStart_Arrogant', 'GS_WalkStop_Arrogant'}
ORDER = [n for n in ['GS_Sprint_Sheathed',
                     'GS_Walk_LaidBack', 'GS_TurnRight90_LaidBack', 'GS_Draw_LaidBack',
                     'GS_Walk_Arrogant', 'GS_WalkStart_Arrogant', 'GS_WalkStop_Arrogant', 'GS_RunBack_Arrogant',
                     'GS_TurnLeft90_Arrogant', 'GS_HitLeft_Arrogant',
                     'GS_Sneak_Disciplined', 'GS_IdleToSprint_Disciplined', 'GS_Hit_Disciplined', 'GS_Draw_Disciplined']
         if n in G.CLIPS or n not in OPTIONAL]
PREVIEW_ONLY = set()                                  # clips made only for previews, not Roblox
ROOT = {k: v for m in MOD.values() for k, v in getattr(m, 'ROOT', {}).items()}

S = {p: 'GS_Sheathed_' + p for p in ('LaidBack', 'Arrogant', 'Disciplined')}
ANY = None                                             # (clip, ANY) = whichever frame of that loop matches
START = {'GS_TurnRight90_LaidBack': S['LaidBack'], 'GS_Draw_LaidBack': S['LaidBack'],
         'GS_WalkStart_Arrogant': S['Arrogant'], 'GS_WalkStop_Arrogant': ('GS_Walk_Arrogant', ANY),
         'GS_TurnLeft90_Arrogant': S['Arrogant'], 'GS_HitLeft_Arrogant': S['Arrogant'],
         'GS_IdleToSprint_Disciplined': S['Disciplined'], 'GS_Hit_Disciplined': S['Disciplined'],
         'GS_Draw_Disciplined': S['Disciplined']}
END = {'GS_TurnRight90_LaidBack': S['LaidBack'], 'GS_Draw_LaidBack': 'GS_Idle_LaidBack',
       'GS_WalkStart_Arrogant': ('GS_Walk_Arrogant', ANY), 'GS_WalkStop_Arrogant': S['Arrogant'],
       'GS_TurnLeft90_Arrogant': S['Arrogant'], 'GS_HitLeft_Arrogant': S['Arrogant'],
       'GS_IdleToSprint_Disciplined': ('GS_Sprint_Sheathed', ANY), 'GS_Hit_Disciplined': S['Disciplined'],
       'GS_Draw_Disciplined': 'GS_Idle_Disciplined'}
PARTS = ('Torso', 'Head', 'Left Arm', 'Right Arm', 'Left Leg', 'Right Leg')


def dist(A, B, rel=False):
    """max difference of part centres and rotations between two poses (rel: each relative to its own torso position)"""
    ta, tb = (A['Torso'][0], B['Torso'][0]) if rel else (0, 0)
    return max(max(float(np.abs((A[p][0] - ta) - (B[p][0] - tb)).max()), float(np.abs(A[p][1] - B[p][1]).max())) for p in PARTS)


def target(spec, pose):
    """(target pose, frame) for a START/END spec; an ANY spec picks the loop frame nearest to `pose` (torso-relative)"""
    if isinstance(spec, str): return G.frames(spec)[0], 0
    fr = G.frames(spec[0]); i = min(range(len(fr) - 1), key=lambda j: dist(fr[j], pose, rel=True))
    return fr[i], i


def _off(P): return (float(P['Torso'][0][0]), float(P['Torso'][0][2]))


OFFSETS = {}
for _nm in [n for n, r in ROOT.items() if not callable(r)]:       # a module's own root curve carries its own offsets
    _fr = G.frames(_nm)
    _o0 = _off(target(START[_nm], _fr[0])[0]) if _nm in START else _off(_fr[0])
    _o1 = _off(target(END[_nm], _fr[-1])[0]) if _nm in END else _o0     # stance to stance (own frame) unless END says
    OFFSETS[_nm] = (_o0, _o1)


MOVING_END = ('GS_IdleToSprint_Disciplined',)   # end at sprint speed: the root keeps it (gs_set._pinned)
for _nm in MOVING_END:
    if _nm in ROOT and not callable(ROOT[_nm]):
        ROOT[_nm] = (lambda nm: lambda fr: GS.root_curve(nm, fr, False, OFFSETS[nm], moving=(False, True)))(_nm)


def check():
    """loops: exact seam; one-shots: root-relative first / last frame = the pose they blend from / into"""
    out = {}
    for nm in ORDER:
        wf, rf, cur = GS.clip(nm, ROOT, OFFSETS)
        r = {'frames': len(rf)}
        if nm in G.LOOPS:
            r['seam'] = round(dist(rf[0], rf[-1]), 5); assert r['seam'] < 0.005, (nm, r)
        for side, spec, P in (('start', START.get(nm), rf[0]), ('end', END.get(nm), rf[-1])):
            if spec is None: continue
            tp, i = target(spec, P)
            r[side] = [spec if isinstance(spec, str) else '%s f%d' % (spec[0], i), round(dist(P, tp), 5)]
            assert r[side][1] < 0.01, (nm, side, r[side])   # 0.01: an armed idle's built f0 sits 0.007 off its key 0 (its own lags)
        out[nm] = r
    return out


def export(out_dir):
    meta = GS.export(out_dir, order=ORDER, root=ROOT, prefix='move', lua='TravelCurves_move.lua', offsets=OFFSETS)
    for m in MOD.values():                       # game numbers the clip can't carry (the animator's module constants)
        n = getattr(m, 'NAME', None)
        if n not in meta: continue
        if hasattr(m, 'AUTHORED_SPEED'): meta[n]['authored_speed'] = round(float(m.AUTHORED_SPEED), 3)
        if hasattr(m, 'MAX_WALKSPEED'): meta[n]['max_walkspeed'] = float(m.MAX_WALKSPEED)
        if hasattr(m, 'F_GRAB'): meta[n]['weld_tween'] = {'f_grab': int(m.F_GRAB), 'k': int(getattr(m, 'K', getattr(m, 'BLEND', 0)))}
    meta['GS_Sprint_Sheathed']['authored_speed'] = float(MOD['mv_sprint_sheathed'].SPEED)
    for n in PREVIEW_ONLY & set(meta): meta[n]['preview_only'] = True
    json.dump(meta, open(os.path.join(out_dir, 'move_meta.json'), 'w'), indent=1)
    follow = {}                                  # Blender preview cameras (gs_job_render.py): the root path (bx = x, by = -z) ...
    for nm in ORDER:
        if nm in ROOT:
            x, z, _ = GS.clip(nm, ROOT, OFFSETS)[2]
            follow[nm] = {'bx': np.round(x - x[0], 4).tolist(), 'by': np.round(-(z - z[0]), 4).tolist()}
    for nm in PREVIEW_ONLY & set(meta):          # ... and the jump preview's rise (the game camera follows the body up)
        T = np.array([P['Torso'][0] for P in G.frames(nm)])
        follow[nm] = {'bx': [0.0] * len(T), 'by': [0.0] * len(T), 'bz': np.round(T[:, 1] - T[0, 1], 4).tolist()}
    json.dump(follow, open(os.path.join(out_dir, 'move_follow.json'), 'w'), separators=(',', ':'))
    return meta


if __name__ == '__main__':
    print(json.dumps(check(), indent=1))
    print(json.dumps(export(sys.argv[1] if len(sys.argv) > 1 else '../mv/export'), indent=1))
