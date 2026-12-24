"""Parkour movement set (2026-10-12): every clip, the self-check, and the exports.

    py -3 gen/pk_set.py check                 every gate in one line per clip + the chains
    py -3 gen/pk_set.py export <out_dir>      pk_rig.json (blender deltas for drive_rig), pk_world.json (preview-only world
                                              copies), pk_meta.json (game numbers), pk_clips.json (generator .rbxanim-equivalent
                                              clip JSON for a quick Studio check without Blender)
"""
import json
import os
import sys

import numpy as np

import pk_base as B
import pk_loco  # noqa: F401
import pk_slide  # noqa: F401
import pk_air as A
M1_FLAGS = dict(SMOOTH=True, NO_INTRUDE=True)   # same m1 build flags as pk_base (its frames() builds every clip here; README v19)

# chains: (clip, which end, the clip / frame it must equal)
CHAINS = [('PK_SlideStart', 0, ('PK_Sprint', None)), ('PK_SlideStart', -1, ('PK_SlideLoop', 0)),
          ('PK_SlideExit', 0, ('PK_SlideLoop', 0)), ('PK_SlideExit', -1, ('PK_Idle', 0)),
          ('PK_Jump', 0, ('PK_Idle', 0)), ('PK_Jump', -1, ('PK_Fall', 0)), ('PK_Land', -1, ('PK_Idle', 0)),
          ('PK_WallJump', -1, ('PK_Fall', 0)), ('PK_LedgeClimb', 0, ('PK_LedgeHang', 0)), ('PK_LedgeClimb', -1, ('PK_Idle', 0))]


def check():
    rows = {}
    for nm in B.ORDER:
        fr = B.frames(nm); g = B.gates(nm, fr)
        cl = {k: v for k, v in g['clipping'].items() if k != 'legs_crossing'}
        rows[nm] = {'frames': len(fr), 'peak': g['summary']['peak'], 'jerk': g['summary']['jerk'], 'seam': g.get('seam'),
                    'clip_max': max(v[0] for v in cl.values()), 'clip_share': max(v[1] for v in cl.values()),
                    'arm_head': g['arm_head'][0], 'arm_leg': g['arm_leg'][0], 'legs_cross': g['legs_cross'][0],
                    'sole_ok': g['sole']['ok'], 'hitbox_top': g['hitbox_top'], 'hitbox_low': g['hitbox_low'],
                    'lowest_corner': g.get('lowest_corner')}
    ch = []
    for nm, end, (tgt, tf) in CHAINS:
        a = B.frames(nm)[end]
        if tf is None:
            d = min(B.dist(a, P) for P in B.frames(tgt))
        else:
            d = B.dist(a, B.frames(tgt)[tf])
        ch.append((nm, end, tgt, round(d, 4)))
    return rows, ch, A._wall_checks()


def export(out):
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import export_bl, rbx_export
    os.makedirs(out, exist_ok=True)
    rig, meta, clips = {}, {}, {}
    for nm in B.ORDER:
        fr = B.frames(nm)
        ep, er = rbx_export.check(fr); assert ep < 1e-6 and er < 1e-6, (nm, ep, er)
        rig[nm] = export_bl.conv(fr)
        m = dict(B.META[nm]); m.update(frames=len(fr), note=B.NOTES[nm], refs=[r[0] for r in B.REFS[nm]])
        meta[nm] = m
        clips[nm] = rbx_export.clip_json(fr, loop=nm in B.LOOPS, priority=m.get('priority', 'Action'))
    world = {'PK_LedgeClimb_W': export_bl.conv(A.build_climb_world())}
    meta['PK_LedgeClimb_W'] = {'frames': len(world['PK_LedgeClimb_W']), 'preview_only': True, 'loop': False}
    meta['_root_climb'] = {'frames': A.CLIMB_N, 'rise': A.CLIMB_RISE, 'forward': A.CLIMB_FWD, 'rise_end': A.RISE_END,
                           'fwd_start': A.FWD_START, 'curve': np.round([A.root_climb(f) for f in range(A.CLIMB_N + 1)], 4).tolist()}
    meta['_geometry'] = {'wall_gap': B.WALL_GAP, 'ledge_hang_drop': B.LEDGE_DROP}
    json.dump(rig, open(os.path.join(out, 'pk_rig.json'), 'w'), separators=(',', ':'))
    json.dump(world, open(os.path.join(out, 'pk_world.json'), 'w'), separators=(',', ':'))
    json.dump(meta, open(os.path.join(out, 'pk_meta.json'), 'w'), indent=1)
    json.dump(clips, open(os.path.join(out, 'pk_clips.json'), 'w'), separators=(',', ':'))
    return {k: len(v) for k, v in rig.items()}


if __name__ == '__main__':
    if len(sys.argv) > 1 and sys.argv[1] == 'export':
        print(export(sys.argv[2]))
    else:
        rows, ch, wall = check()
        for nm, r in rows.items():
            print('%-15s %3d f  peak %5.1f jerk %4.1f  clip %.2f/%3.0f%%  arm_head %.2f arm_leg %.2f legs %.2f  sole %-5s top %.2f low %.2f%s' % (
                nm, r['frames'], r['peak'], r['jerk'], r['clip_max'], 100 * r['clip_share'], r['arm_head'], r['arm_leg'], r['legs_cross'],
                r['sole_ok'], r['hitbox_top'], r['hitbox_low'], '' if r['seam'] is None else '  seam %.0e' % r['seam']))
        for c in ch: print('chain', c)
        print('wall', json.dumps(wall))
